/*
 * 为展示环境生成一套可重复运行的校园互动数据。
 * 默认只新增带 [展示数据] 标记的记录，不改动原有内容。
 * node scripts/seed-demo-data.js --clean 可移除本脚本生成的数据。
 */
const bcrypt = require('bcryptjs');
const db = require('../db/database');

const DEMO_TAG = '展示演示';
const DEMO_PREFIX = '[展示数据]';
const now = Date.now();
const stamp = (daysAgo, hoursAgo = 0) => {
  const d = new Date(now - ((daysAgo * 24 + hoursAgo) * 60 * 60 * 1000));
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const demoStudents = [
  ['DEMO001', '林同学', '小林', 'initial'],
  ['DEMO002', '陈同学', '橘子汽水', 'planet'],
  ['DEMO003', '许同学', '晚风', 'leaf'],
  ['DEMO004', '周同学', '周末不躺平', 'sun'],
  ['DEMO005', '沈同学', '阿沈', 'star']
];

function insertDemoStudent(student) {
  const [studentNo, realName, nickname, avatar] = student;
  const existing = db.prepare('SELECT id FROM students WHERE student_no = ?').get(studentNo);
  if (existing) return existing.id;
  return Number(db.prepare(`
    INSERT INTO students (student_no, real_name, password_hash, nickname, personal_avatar, anonymous_avatar, must_change_password)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(studentNo, realName, bcrypt.hashSync('demo1234', 8), nickname, avatar, avatar).lastInsertRowid);
}

function clean() {
  db.exec('BEGIN IMMEDIATE');
  try {
    const indexedPosts = db.prepare("SELECT entity_id AS id FROM demo_records WHERE entity_type='post'").all().map(row => row.id);
    const legacyPosts = db.prepare("SELECT id FROM posts WHERE tags LIKE ? OR title LIKE ? OR content LIKE ?").all(`%${DEMO_TAG}%`, `${DEMO_PREFIX}%`, `${DEMO_PREFIX}%`).map(row => row.id);
    const postIds = [...new Set([...indexedPosts, ...legacyPosts])];
    if (postIds.length) {
      const placeholders = postIds.map(() => '?').join(',');
      db.prepare(`DELETE FROM post_reactions WHERE post_id IN (${placeholders})`).run(...postIds);
      db.prepare(`DELETE FROM post_likes WHERE post_id IN (${placeholders})`).run(...postIds);
      db.prepare(`DELETE FROM post_favorites WHERE post_id IN (${placeholders})`).run(...postIds);
      db.prepare(`DELETE FROM featured WHERE post_id IN (${placeholders})`).run(...postIds);
      const comments = db.prepare(`SELECT id FROM comments WHERE post_id IN (${placeholders})`).all(...postIds).map(row => row.id);
      if (comments.length) {
        const cp = comments.map(() => '?').join(',');
        db.prepare(`DELETE FROM comment_images WHERE comment_id IN (${cp})`).run(...comments);
        db.prepare(`DELETE FROM comments WHERE id IN (${cp})`).run(...comments);
      }
      db.prepare(`DELETE FROM post_images WHERE post_id IN (${placeholders})`).run(...postIds);
      if (comments.length) {
        const cp = comments.map(() => '?').join(',');
        db.prepare(`DELETE FROM reports WHERE (target_type='post' AND target_id IN (${placeholders})) OR (target_type='comment' AND target_id IN (${cp}))`).run(...postIds, ...comments);
      } else {
        db.prepare(`DELETE FROM reports WHERE target_type='post' AND target_id IN (${placeholders})`).run(...postIds);
      }
      db.prepare(`DELETE FROM posts WHERE id IN (${placeholders})`).run(...postIds);
    }
    const indexedLetters = db.prepare("SELECT entity_id AS id FROM demo_records WHERE entity_type='letter'").all().map(row => row.id);
    const legacyLetters = db.prepare("SELECT id FROM letters WHERE id IN (SELECT letter_id FROM letter_messages WHERE content LIKE ?)").all(`${DEMO_PREFIX}%`).map(row => row.id);
    const letters = [...new Set([...indexedLetters, ...legacyLetters])];
    if (letters.length) {
      const lp = letters.map(() => '?').join(',');
      const messages = db.prepare(`SELECT id FROM letter_messages WHERE letter_id IN (${lp})`).all(...letters).map(row => row.id);
      if (messages.length) {
        const mp = messages.map(() => '?').join(',');
        db.prepare(`DELETE FROM letter_images WHERE message_id IN (${mp})`).run(...messages);
        db.prepare(`DELETE FROM letter_messages WHERE id IN (${mp})`).run(...messages);
      }
      db.prepare(`DELETE FROM letters WHERE id IN (${lp})`).run(...letters);
    }
    const indexedVotes = db.prepare("SELECT entity_id AS id FROM demo_records WHERE entity_type='vote'").all().map(row => row.id);
    const legacyVotes = db.prepare('SELECT id FROM votes WHERE title LIKE ?').all(`${DEMO_PREFIX}%`).map(row => row.id);
    const votes = [...new Set([...indexedVotes, ...legacyVotes])];
    if (votes.length) {
      const vp = votes.map(() => '?').join(',');
      db.prepare(`DELETE FROM vote_records WHERE vote_id IN (${vp})`).run(...votes);
      db.prepare(`DELETE FROM votes WHERE id IN (${vp})`).run(...votes);
    }
    const indexedAnnouncements = db.prepare("SELECT entity_id AS id FROM demo_records WHERE entity_type='announcement'").all().map(row => row.id);
    const legacyAnnouncements = db.prepare("SELECT id FROM announcements WHERE title LIKE ?").all(`${DEMO_PREFIX}%`).map(row => row.id);
    const announcements = [...new Set([...indexedAnnouncements, ...legacyAnnouncements])];
    if (announcements.length) {
      const ap = announcements.map(() => '?').join(',');
      db.prepare(`DELETE FROM announcements WHERE id IN (${ap})`).run(...announcements);
    }
    db.prepare("DELETE FROM topic_follows WHERE user_id IN (SELECT id FROM students WHERE student_no LIKE 'DEMO%')").run();
    db.prepare("DELETE FROM student_notes WHERE title LIKE ? OR content LIKE ?").run(`${DEMO_PREFIX}%`, `${DEMO_PREFIX}%`);
    db.prepare("DELETE FROM post_drafts WHERE title LIKE ? OR content LIKE ?").run(`${DEMO_PREFIX}%`, `${DEMO_PREFIX}%`);
    db.exec('DELETE FROM demo_records');
    db.prepare("DELETE FROM students WHERE student_no LIKE 'DEMO%'").run();
    db.exec('COMMIT');
    console.log('已清理展示数据。');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function seed() {
  if (db.prepare("SELECT id FROM demo_records LIMIT 1").get() || db.prepare('SELECT id FROM posts WHERE tags LIKE ? LIMIT 1').get(`%${DEMO_TAG}%`)) {
    console.log('展示数据已经存在，本次跳过。需要重新生成时先运行 --clean。');
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const students = [1, ...demoStudents.map(insertDemoStudent)];
    const admin = db.prepare("SELECT id, display_name FROM admins WHERE role='super' AND is_active=1 ORDER BY id LIMIT 1").get();
    if (!admin) throw new Error('找不到可用的顶级管理员。');
    const record = db.prepare('INSERT OR IGNORE INTO demo_records (entity_type, entity_id) VALUES (?, ?)');

    const postData = [
      ['study', '期末复习资料怎么整理更高效？', '最近在整理高数和专业课笔记，发现按章节归档比按日期更好找。大家还有什么整理资料的小技巧吗？', 'discussion', '学习 资料 考试', 0],
      ['study', '图书馆靠窗位置真的太难抢了', '早八结束去图书馆，靠窗位置已经坐满了。有人知道哪几个时间段比较容易找到空位吗？', 'help', '自习 学习', 2],
      ['study', '分享一个我的考研打卡方法', '把每天的任务拆成三个小块，完成一块就做一个记号，压力比列一长串计划小很多。', 'share', '考研 学习', 3],
      ['study', '求推荐适合小组讨论的教室', '我们小组下周要做课程展示，需要能投屏、晚上也比较安静的教室，先谢谢大家。', 'help', '学习 课程', 4],
      ['life', '食堂新窗口的番茄牛腩值得冲吗？', '今天路过看到新窗口开张，排队的人还不少。已经尝过的同学可以说说口味和分量吗？', 'discussion', '食堂 生活', 1],
      ['life', '校园里适合散步的路线分享', '傍晚从操场绕到湖边再回宿舍，大概四十分钟，风很舒服。欢迎大家补充自己的校园散步路线。', 'share', '生活 日常', 2],
      ['life', '捡到一串钥匙，失主请看这里', '在二号教学楼门口捡到一串钥匙，钥匙扣是蓝色小鲸鱼。请失主在帖子下留言确认。', 'lost', '失物招领 生活', 3],
      ['life', '毕业季闲置物品怎么处理比较方便？', '有几本教材和一个小台灯想转出去，大家一般会选择二手平台还是校内交换？', 'secondhand', '二手 生活', 4],
      ['study', '选课前大家会看哪些信息？', '课程难度、老师风格和时间安排，我通常会一起看，欢迎分享你的选课经验。', 'discussion', '选课 学习', 1],
      ['study', '有没有适合早起学习的自习室？', '最近想调整作息，想找一个早上七点左右就开放、安静一点的地方。', 'help', '自习 学习', 2],
      ['study', '专业课错题应该怎么复盘？', '我会把错题按知识点重新归类，每周末再做一次，不知道大家还有没有更高效的方法。', 'share', '考试 资料', 3],
      ['study', '求一份课程展示的排版建议', '我们的展示内容已经准备好了，但页面层次还不够清晰，欢迎大家给点排版建议。', 'help', '课程 学习', 4],
      ['study', '考试周如何安排休息时间？', '连续学习容易效率下降，我现在会每五十分钟起来走一走，大家的节奏是什么样的？', 'discussion', '考试 学习', 1],
      ['study', '图书馆打印资料方便吗？', '第一次去打印，想知道是否需要提前准备校园卡，还是手机就可以操作。', 'discussion', '资料 学习', 2],
      ['study', '考研英语单词打卡互相监督', '准备和几位同学一起坚持到暑假，每天完成固定数量，想找同样需要监督的小伙伴。', 'share', '考研 学习', 3],
      ['study', '竞赛报名材料需要哪些内容？', '准备报名一个校级竞赛，通知里的要求看得有些零散，有经验的同学可以帮忙梳理一下吗？', 'help', '竞赛 学习', 4],
      ['study', '有没有推荐的笔记软件？', '主要记录课堂重点和课后思路，希望能在电脑和手机之间同步。', 'discussion', '资料 学习', 1],
      ['study', '转专业申请时间怎么查？', '最近在了解转专业流程，想确认一下申请时间和材料是不是每年都会有调整。', 'help', '转专业 学习', 2],
      ['study', '分享我整理课程资料的文件夹结构', '按课程、章节和资料类型分层之后，找文件比以前快了很多，发出来给大家参考。', 'share', '资料 学习', 3],
      ['study', '晚上自习适合带耳塞吗？', '旁边有讨论声时容易分心，想听听大家对耳塞和降噪耳机的使用感受。', 'discussion', '自习 学习', 4],
      ['study', '期末复习从哪门课开始比较好？', '几门课的考试时间挨得很近，想先安排一门难度高的，大家一般怎么排序？', 'discussion', '考试 学习', 1],
      ['study', '求推荐安静的小组讨论地点', '教室经常临时被占用，有没有可以提前预约的地方？', 'help', '课程 学习', 2],
      ['study', '自习室里哪些小习惯最影响别人？', '我觉得长时间外放视频和占座都挺影响体验，大家还遇到过哪些情况？', 'discussion', '自习 学习', 3],
      ['study', '考研计划需要每天精确到小时吗？', '我更适合按任务完成度来安排，想知道大家是怎么保持计划弹性的。', 'discussion', '考研 学习', 4],
      ['study', '课程论文引用格式求助', '第一次写课程论文，参考文献格式总是调整不好，有没有清晰的模板可以参考？', 'help', '课程 资料', 1],
      ['study', '分享一个整理错题的小卡片方法', '把错误原因写在正面，正确思路写在背面，复习时很适合快速抽查。', 'share', '考试 资料', 2],
      ['study', '新学期想养成每天阅读的习惯', '先从每天二十分钟开始，希望找几位同学一起打卡，互相分享读到的好句子。', 'share', '学习 日常', 3],
      ['study', '有没有人一起准备英语口语考试？', '想找几位同学每周练习两次，互相纠正表达和发音。', 'help', '考试 学习', 4],
      ['life', '宿舍夜间洗衣机需要排队吗？', '最近晚上洗衣服的人变多了，想问问大家一般哪个时间段比较空。', 'discussion', '宿舍 生活', 1],
      ['life', '社团招新到底怎么选？', '兴趣很多但时间有限，大家选择社团时会优先看活动频率还是认识的同学？', 'discussion', '社团 生活', 2],
      ['life', '校园二手交易怎样确认物品状态？', '打算买一个二手显示器，第一次在线下交易，想听听大家的验货经验。', 'help', '二手 生活', 3],
      ['life', '食堂哪家窗口适合一个人吃？', '有些窗口座位比较拥挤，想找一个午休时间也比较容易找到位置的地方。', 'discussion', '食堂 生活', 4],
      ['life', '宿舍收纳有没有省空间的办法？', '换季衣服越来越多，准备买一些收纳盒，欢迎推荐好用又不占地方的款式。', 'share', '宿舍 生活', 1],
      ['life', '校园卡突然无法刷卡怎么办？', '今天在食堂遇到刷卡失败，想知道是去服务中心处理还是可以线上报修。', 'help', '生活 求助', 2],
      ['life', '分享一条周末骑行路线', '从南门出发绕湖一圈再到操场，路程不长，周末天气好时很适合放松。', 'share', '生活 日常', 3],
      ['life', '失物招领：黑色保温杯', '在自习室最后一排看到一个黑色保温杯，杯身有白色字母，需要的同学可以留言。', 'lost', '失物招领 生活', 4],
      ['life', '宿舍公共区域卫生怎么分工？', '我们想重新安排值日表，让每个人的任务更平均，大家有什么好方法吗？', 'discussion', '宿舍 生活', 1],
      ['life', '兼职信息一般在哪里看？', '想找周末的短期兼职，优先考虑校内岗位，欢迎分享靠谱的信息来源。', 'help', '兼职 生活', 2],
      ['life', '社团活动照片可以在哪里查看？', '上次活动拍了不少照片，不知道有没有统一的共享相册。', 'discussion', '社团 生活', 3],
      ['life', '夏天宿舍降温小技巧分享', '除了小风扇和遮光帘，大家还有什么不花太多钱的降温方法？', 'share', '宿舍 生活', 4],
      ['life', '食堂早餐有哪些不踩雷选择？', '早课前时间比较紧，想找一些出餐快、分量合适的早餐。', 'discussion', '食堂 生活', 1],
      ['life', '二手教材交换有没有固定时间？', '几门课的教材用完了，想和下一届同学交换，学校有没有集中活动？', 'secondhand', '二手 生活', 2],
      ['life', '捡到一把透明雨伞', '在教学楼入口处看到一把透明长柄伞，失主可以留言说说伞柄上的挂件。', 'lost', '失物招领 生活', 3],
      ['life', '校园里适合看日落的地方', '最近天气不错，想找一个能看到晚霞又不会太拥挤的位置。', 'share', '生活 日常', 4],
      ['life', '宿舍熄灯后如何保持安静？', '大家作息不太一样，想和室友一起约定一个更舒服的晚间规则。', 'discussion', '宿舍 生活', 1],
      ['life', '有没有人一起参加周末志愿活动？', '想利用周末做点有意义的事情，欢迎分享近期的志愿活动信息。', 'share', '生活 社团', 2],
      ['life', '食堂窗口可以增加素食选项吗？', '最近想少吃几天肉，如果有更多简单的素食选择就方便很多。', 'discussion', '食堂 生活', 3],
      ['life', '闲置台灯低价转让', '毕业整理出一盏使用不久的台灯，功能正常，校内面交即可。', 'secondhand', '二手 生活', 4]
    ];
    const postIds = [];
    for (let i = 0; i < postData.length; i++) {
      const [zone, title, content, type, tags, ownerIndex] = postData[i];
      const owner = students[ownerIndex];
      const nickname = db.prepare('SELECT nickname, real_name, personal_avatar FROM students WHERE id=?').get(owner);
      const isAnonymous = i % 3 === 0 ? 0 : 1;
      const displayName = isAnonymous ? (nickname.nickname || nickname.real_name) : nickname.real_name;
      const result = db.prepare(`
        INSERT INTO posts (user_id, zone, title, avatar_key, post_type, help_status, content, is_anonymous, display_name, tags, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(owner, zone, title, nickname.personal_avatar || 'initial', type, 'open', content, isAnonymous, displayName, tags, stamp(i % 6, i % 7));
      postIds.push(Number(result.lastInsertRowid));
      record.run('post', Number(result.lastInsertRowid));
    }

    const commentTexts = [
      '我也习惯按章节整理，另外会留一页记录错题来源，之后复盘很方便。',
      '我一般十点半左右去，三楼靠里的位置通常还有空。',
      '这个方法看起来很适合容易拖延的人，今晚就试试。',
      '可以看看教学楼 B 区，晚上六点后有几间空教室。',
      '番茄牛腩我今天吃了，酸甜口，肉给得还挺足。',
      '我喜欢沿着体育馆后面走，晚上灯光很漂亮。',
      '钥匙已经找到啦，谢谢发帖的同学！',
      '校内二手群出得很快，建议拍清楚物品状态。'
    ];
    const commentIds = [];
    for (let i = 0; i < postIds.length; i++) {
      const postId = postIds[i];
      const first = students[(i + 2) % students.length];
      const identity = db.prepare('SELECT nickname, real_name, personal_avatar FROM students WHERE id=?').get(first);
      const comment = db.prepare(`INSERT INTO comments (post_id,user_id,content,is_anonymous,display_name,is_admin_reply,avatar_key,created_at) VALUES (?,?,?,?,?,?,?,?)`)
        .run(postId, first, commentTexts[i % commentTexts.length], 1, identity.nickname || identity.real_name, 0, identity.anonymous_avatar || 'planet', stamp(Math.max(0, i - 2), 1));
      commentIds.push(Number(comment.lastInsertRowid));
      if (i % 2 === 0) {
        const reply = db.prepare(`INSERT INTO comments (post_id,admin_id,content,is_anonymous,display_name,is_admin_reply,avatar_key,created_at) VALUES (?,?,?,?,?,?,?,?)`)
          .run(postId, admin.id, '收到你的建议了，我们会继续跟进，也欢迎同学补充更多信息。', 0, admin.display_name || '管理员', 1, 'initial', stamp(Math.max(0, i - 1), 0));
        commentIds.push(Number(reply.lastInsertRowid));
      }
    }
    db.prepare('INSERT INTO reports (target_type,target_id,reporter_user_id,reason,status,created_at) VALUES (?,?,?,?,?,?)')
      .run('post', postIds[1], students[1], '内容需要补充来源', 'pending', stamp(0, 3));
    db.prepare('INSERT INTO reports (target_type,target_id,reporter_user_id,reason,status,created_at) VALUES (?,?,?,?,?,?)')
      .run('comment', commentIds[1], students[2], '建议管理员关注这条回复', 'pending', stamp(0, 2));

    const like = db.prepare('INSERT OR IGNORE INTO post_likes (post_id,user_id,created_at) VALUES (?,?,?)');
    const favorite = db.prepare('INSERT OR IGNORE INTO post_favorites (post_id,user_id,created_at) VALUES (?,?,?)');
    const reaction = db.prepare('INSERT OR IGNORE INTO post_reactions (post_id,student_id,emoji,created_at) VALUES (?,?,?,?)');
    postIds.forEach((postId, i) => {
      [students[1 + (i % 5)], students[1 + ((i + 2) % 5)], students[1 + ((i + 3) % 5)]].forEach((uid, j) => like.run(postId, uid, stamp(Math.max(0, i - j), j)));
      if (i % 2 === 0) favorite.run(postId, students[1 + (i % 5)], stamp(i, 2));
      reaction.run(postId, students[1 + (i % 5)], i % 2 ? '🔥' : '👍', stamp(i, 3));
    });
    postIds.slice(0, 4).forEach(postId => db.prepare('INSERT OR IGNORE INTO featured (post_id,created_at) VALUES (?,?)').run(postId, stamp(1)));

    const follow = db.prepare('INSERT OR IGNORE INTO topic_follows (user_id,topic,last_seen_post_id,created_at) VALUES (?,?,0,?)');
    [['学习', '考研', '资料'], ['食堂', '生活', '二手']].forEach((topics, i) => topics.forEach(topic => follow.run(students[i + 1], topic, stamp(5))));
    ['考研', '食堂', '生活'].forEach(topic => follow.run(1, topic, stamp(2)));

    const announcement = db.prepare('INSERT INTO announcements (title,content,pinned,created_by_admin_id,created_at) VALUES (?,?,?,?,?)');
    const announcementOne = announcement.run('校园服务体验周开始啦', '欢迎同学在交流区分享校园生活，也可以通过私密信件向老师反馈问题。', 1, admin.id, stamp(1));
    const announcementTwo = announcement.run('本周投票开放', '关于晚间自习空间的意见征集已经开始，欢迎参与。', 0, admin.id, stamp(2));
    record.run('announcement', Number(announcementOne.lastInsertRowid));
    record.run('announcement', Number(announcementTwo.lastInsertRowid));

    const vote = db.prepare('INSERT INTO votes (title,description,start_time,end_time,created_by_admin_id,created_at) VALUES (?,?,?,?,?,?)').run('晚间自习空间开放到几点更合适？', '希望了解大家对晚间学习空间开放时间的真实需求。', stamp(1), stamp(-5), admin.id, stamp(1));
    const voteId = Number(vote.lastInsertRowid);
    record.run('vote', voteId);
    const choices = ['支持', '支持', '中立', '反对', '支持', '支持'];
    students.forEach((uid, i) => db.prepare('INSERT INTO vote_records (vote_id,user_id,choice,created_at) VALUES (?,?,?,?)').run(voteId, uid, choices[i], stamp(Math.max(0, i - 1))));

    const letter = db.prepare('INSERT INTO letters (sender_user_id,receiver_admin_id,category,is_anonymous,created_at) VALUES (?,?,?,?,?)').run(1, admin.id, '学习方面', 1, stamp(1));
    const letterId = Number(letter.lastInsertRowid);
    record.run('letter', letterId);
    db.prepare('INSERT INTO letter_messages (letter_id,sender_type,sender_user_id,content,is_anonymous,display_name,is_read,created_at) VALUES (?,?,?,?,?,?,?,?)').run(letterId, 'student', 1, '老师您好，想咨询一下下学期选课和学习空间安排。', 1, 'JK', 1, stamp(1));
    db.prepare('INSERT INTO letter_messages (letter_id,sender_type,sender_admin_id,content,is_anonymous,display_name,is_read,created_at) VALUES (?,?,?,?,?,?,?,?)').run(letterId, 'admin', admin.id, '你好，选课通知会在公告区同步，学习空间的意见也已经纳入本周投票。', 0, admin.display_name || '管理员', 0, stamp(0, 5));
    const lifeLetter = db.prepare('INSERT INTO letters (sender_user_id,receiver_admin_id,category,is_anonymous,created_at) VALUES (?,?,?,?,?)').run(students[1], admin.id, '生活权益', 1, stamp(3));
    record.run('letter', Number(lifeLetter.lastInsertRowid));
    db.prepare('INSERT INTO letter_messages (letter_id,sender_type,sender_user_id,content,is_anonymous,display_name,is_read,created_at) VALUES (?,?,?,?,?,?,?,?)').run(Number(lifeLetter.lastInsertRowid), 'student', students[1], '食堂新窗口的开放时间可以再延长一点吗？', 1, '小林', 0, stamp(3));

    db.exec('COMMIT');
    console.log(`展示数据已生成：${postIds.length} 篇帖子、${commentIds.length} 条评论、1 个投票、2 封私密信件。`);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (process.argv.includes('--clean')) clean();
else seed();
