// 数据库连接与初始化
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

let filename = path.join(process.env.DATA_DIR || __dirname, 'data.db');
let connection;

function open() {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return database;
}

function current() {
  if (!connection) {
    connection = open();
    migrate(connection);
  }
  return connection;
}

function migrate(db) {
  // 旧库幂等迁移：posts 补 accepted_comment_id（求助帖采纳的最佳回答）
  try { db.exec('ALTER TABLE posts ADD COLUMN accepted_comment_id INTEGER'); } catch (e) { /* 列已存在则忽略 */ }

  // 执行建表语句（IF NOT EXISTS，可重复执行）
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const addExamTopic = !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='post_files'").get();
  db.exec(schema);
  if (!db.prepare('PRAGMA table_info(student_notes)').all().some(column => column.name === 'pinned')) {
    db.exec('ALTER TABLE student_notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  }
  for (const [table, column, fallback] of [['students','profile_cover','campus'], ['students','profile_cover_y','50'], ['students','personal_avatar','initial'], ['students','anonymous_avatar','planet'], ['posts','avatar_key','initial'], ['comments','avatar_key','initial']]) {
    if (!db.prepare('PRAGMA table_info(' + table + ')').all().some(item => item.name === column)) {
      db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + " TEXT NOT NULL DEFAULT '" + fallback + "'");
    }
  }
  // 记录关注话题上次查看到的帖子，升级已有数据库时保留全部关注关系。
  if (!db.prepare('PRAGMA table_info(topic_follows)').all().some(column => column.name === 'last_seen_post_id')) {
    db.exec('ALTER TABLE topic_follows ADD COLUMN last_seen_post_id INTEGER NOT NULL DEFAULT 0');
  }

  // 旧库升级：posts 表补充 tags 话题标签列（新库由 schema.sql 直接创建，列已存在时忽略报错）
  try { db.exec("ALTER TABLE posts ADD COLUMN tags TEXT NOT NULL DEFAULT ''"); } catch (e) { /* 列已存在 */ }

  // 旧库升级：posts 表补充 title 标题列（同上，幂等）
  try { db.exec("ALTER TABLE posts ADD COLUMN title TEXT NOT NULL DEFAULT ''"); } catch (e) { /* 列已存在 */ }

  // 旧库升级：posts 表补充内容类型与求助状态列（同上，幂等）
  try { db.exec("ALTER TABLE posts ADD COLUMN post_type TEXT NOT NULL DEFAULT 'discussion'"); } catch (e) { /* 列已存在 */ }
  try { db.exec("ALTER TABLE posts ADD COLUMN help_status TEXT NOT NULL DEFAULT 'open'"); } catch (e) { /* 列已存在 */ }

  // 初始化默认顶级管理员账户（仅当系统中还没有顶级管理员时）
  function initDefaultSuperAdmin() {
    const row = db.prepare("SELECT COUNT(*) AS c FROM admins WHERE role = 'super'").get();
    if (row && row.c > 0) return;
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_INITIAL_PASSWORD || 'admin123';
    const hash = bcrypt.hashSync(password, 10);
    db.prepare(
      "INSERT INTO admins (username, display_name, password_hash, role, must_change_password, is_active) VALUES (?, ?, ?, 'super', 1, 1)"
    ).run(username, '超级管理员', hash);
    console.log('[初始化] 已创建顶级管理员（首次登录需修改密码）');
  }
  initDefaultSuperAdmin();

  // 初始化默认分区话题（仅当话题表为空时写入一次；管理员后续可在后台增删改）
  function initDefaultTopics() {
    const row = db.prepare('SELECT COUNT(*) AS n FROM zone_topics').get();
    if (row && row.n > 0) return;
    const ins = db.prepare('INSERT INTO zone_topics (zone, name, sort_order) VALUES (?, ?, ?)');
    ['选课', '考试', '考研', '竞赛', '资料', '自习', '转专业'].forEach((name, i) => ins.run('study', name, i + 1));
    ['食堂', '宿舍', '社团', '兼职', '二手', '失物招领', '情感', '求助'].forEach((name, i) => ins.run('life', name, i + 1));
    console.log('[初始化] 已写入默认分区话题（学习 7 个 / 生活 8 个，管理员可在后台调整）');
  }
  initDefaultTopics();
  if (addExamTopic) db.prepare("INSERT OR IGNORE INTO zone_topics(zone,name,sort_order) VALUES('study','往年真题',99)").run();
}

function close() {
  connection?.close();
  connection = undefined;
}

function restore(file, snapshot) {
  close();
  filename = file;
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(filename + suffix, { force: true });
  if (snapshot) {
    fs.writeFileSync(filename, snapshot);
    connection = open();
  }
}

function snapshot() {
  const database = current();
  if (database.isTransaction) throw new Error('Cannot save an unfinished SQLite transaction.');
  database.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  return fs.readFileSync(filename);
}

module.exports = {
  prepare: (...args) => current().prepare(...args),
  exec: (...args) => current().exec(...args),
  migrate: () => connection ? migrate(connection) : current(),
  restore,
  close,
  snapshot,
  changes: () => current().prepare('SELECT total_changes() AS count').get().count
};
