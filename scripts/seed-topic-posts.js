// 本地展示数据：每个当前话题新增 15 条，保留已有帖子。
// node scripts/seed-topic-posts.js --check 只检查；无参数执行导入。
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const catalog = require('./topic-demo-content');

const checkOnly = process.argv.includes('--check');
const root = path.join(__dirname, '..');
const filename = path.join(process.env.DATA_DIR || path.join(root, 'db'), 'data.db');
const db = new DatabaseSync(filename, { readOnly: checkOnly });
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
try {
  const topics = db.prepare('SELECT zone, name FROM zone_topics ORDER BY zone, sort_order, id').all();
  const authors = db.prepare("SELECT * FROM students WHERE student_no IN ('DEMO001','DEMO002','DEMO003','DEMO004','DEMO005') ORDER BY id").all();
  assert.ok(authors.length, '需要已有的展示学生账号，避免使用真实学生身份发帖。');
  assert.ok(topics.length, '没有可导入的话题。');
  for (const { name } of topics) {
    const rows = catalog[name];
    assert.ok(rows, '尚未准备该话题的内容：' + name);
    assert.equal(rows.length, 15, name + '必须恰好有15条样例');
    assert.equal(new Set(rows.map(row => row.title)).size, 15, name + '标题不得重复');
    for (const { title, body } of rows) {
      assert.ok(title.length >= 4 && title.length <= 40, '标题长度不合规：' + title);
      assert.ok(body.length >= 25 && body.length < 750, '正文长度不合规：' + title);
    }
  }
  const existing = db.prepare(`SELECT p.id FROM posts p JOIN demo_records d
    ON d.entity_type='post' AND d.entity_id=p.id
    WHERE p.zone=? AND p.title=? AND p.tags=? AND p.deleted_at IS NULL`);
  const tagsFor = name => name;
  let missing = 0;
  for (const { zone, name } of topics) {
    for (const row of catalog[name]) if (!existing.get(zone, row.title, tagsFor(name))) missing++;
  }
  console.log(`校验通过：${topics.length}个话题，每个15条，共${topics.length * 15}条样例；待新增${missing}条。`);
  if (!checkOnly && missing) {
    const backups = path.join(root, 'backups');
    fs.mkdirSync(backups, { recursive: true });
    const backup = path.join(backups, 'before-topic-posts-' + Date.now() + '.db');
    db.prepare('VACUUM INTO ?').run(backup);
    console.log('导入前备份：' + backup);
    const insert = db.prepare(`INSERT INTO posts
      (user_id, zone, title, avatar_key, post_type, content, is_anonymous, display_name, tags, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`);
    const record = db.prepare("INSERT OR IGNORE INTO demo_records (entity_type, entity_id) VALUES ('post', ?)");
    db.exec('BEGIN IMMEDIATE');
    try {
      let count = 0;
      topics.forEach(({ zone, name }, topicIndex) => {
        catalog[name].forEach(({ title, body }, i) => {
          const tags = tagsFor(name);
          if (existing.get(zone, title, tags)) return;
          const author = authors[(topicIndex + i) % authors.length];
          let type = /怎么|如何|哪些|怎么办|吗$|需要问谁/.test(title) ? 'help' : i % 3 === 0 ? 'share' : 'discussion';
          if (name === '二手' && /转让|求购|收一套/.test(title)) type = 'secondhand';
          if (name === '失物招领' && /拾到|寻找|遗落/.test(title)) type = 'lost';
          const date = new Date(Date.now() - ((i * topics.length + topicIndex) * 90 + 15) * 60000);
          // SQLite 时间格式与站内其他帖子保持一致，使用本地时区。
          const pad = n => String(n).padStart(2, '0');
          const stamp = `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
          const result = insert.run(author.id, zone, title, author.anonymous_avatar || 'planet', type,
            body, author.nickname || '同学', tags, stamp);
          record.run(Number(result.lastInsertRowid));
          count++;
        });
      });
      db.exec('COMMIT');
      console.log('实际新增：' + count + '条。');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  for (const { zone, name } of topics) {
    const count = catalog[name].filter(row => existing.get(zone, row.title, tagsFor(name))).length;
    console.log(`${zone === 'study' ? '学习区' : '生活区'} / ${name}：${count}条话题样例`);
    if (!checkOnly) assert.equal(count, 15);
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [], '数据库关联检查失败');
} finally {
  db.close();
}
