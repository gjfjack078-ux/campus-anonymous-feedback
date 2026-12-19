// 校园匿名交流与意见反馈平台 - 主入口
const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const XLSX = require('xlsx');
const iconv = require('iconv-lite');
const fs = require('fs');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const db = require('./db/database');
const recommendTopics = require('./lib/topic-recommendations');
const { requireStudent, requireAdmin, requireSuper, requirePasswordChanged } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const production = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
const databaseUrl = process.env.DATABASE_URL;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('PORT must be a valid TCP port.');
if (process.env.RENDER === 'true' && !databaseUrl) throw new Error('DATABASE_URL is required on Render.');
if (production && (process.env.SESSION_SECRET || '').length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters in production.');
}
if (production && (process.env.ADMIN_INITIAL_PASSWORD || '').trim().length < 6) {
  throw new Error('ADMIN_INITIAL_PASSWORD must contain at least 6 characters in production.');
}
if (production && (process.env.STUDENT_INITIAL_PASSWORD || '').trim().length < 6) {
  throw new Error('STUDENT_INITIAL_PASSWORD must contain at least 6 characters in production.');
}
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
else if (process.env.TRUST_PROXY === 'loopback') app.set('trust proxy', 'loopback');
app.get('/healthz', (req, res) => res.status(200).type('text').send('ok'));
const avatars = require('./lib/avatars');
const profileCovers = require('./lib/profile-covers');
app.locals.AVATAR_OPTIONS = avatars.options;
app.get('/avatars/:key.svg', (req, res) => {
  const image = avatars.svg(req.params.key);
  if (!image) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400').type('image/svg+xml').send(image);
});

// 学生统一初始密码（批量导入时使用，首次登录后需修改）
const STUDENT_INITIAL_PASSWORD = process.env.STUDENT_INITIAL_PASSWORD || '123456';
const ADMIN_INITIAL_PASSWORD = process.env.ADMIN_INITIAL_PASSWORD || 'admin123';

// 交流区名称映射
const ZONE_NAMES = { study: '学习交流区', life: '生活交流区' };

// 各分区预设话题由管理员在后台维护（zone_topics 表；新库首次启动写入默认话题）。
// 发帖预设 chips、话题广场、交流区筛选行均从表实时读取，管理员修改后即时生效。
function zoneTopics(zone) {
  return db.prepare('SELECT name FROM zone_topics WHERE zone = ? ORDER BY sort_order, id').all(zone).map(r => r.name);
}

// 私密信件类别
const LETTER_CATEGORIES = ['心理', '生活权益', '学习方面', '其他'];
const LETTER_CONTENT_MAX = 1000; // 信件正文/回复长度上限（字）

// 把任意输入安全地转成字符串（防止 undefined / 数组导致 SQL 参数绑定报错）
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// 投票固定三选项
const VOTE_CHOICES = ['支持', '反对', '中立'];

// 内容治理：发帖/评论频率限制与重复内容拦截（只限制学生，管理员回复和公告不受影响）
const POST_COOLDOWN_SECONDS = 15;
const COMMENT_COOLDOWN_SECONDS = 10;
const DUPLICATE_WINDOW_MINUTES = 10;

// 文本归一化：trim + 合并连续空白（重复内容比较用）
const normalizeText = (s) => str(s).replace(/\s+/g, ' ').trim();

// 拦截时删除 multer 已落盘的本次图片，避免留下孤儿文件
function cleanupUploadedFiles(req) {
  req.discardUploads = true;
  if (req.files && req.files.length) {
    req.files.forEach(f => fs.unlink(f.path, () => {}));
  }
}

// 距数据库时间字符串（YYYY-MM-DD HH:MM:SS）的秒数差；解析失败返回 Infinity（不拦截）
function secondsSince(dbTime) {
  const t = new Date(String(dbTime || '').replace(' ', 'T'));
  return isNaN(t.getTime()) ? Infinity : (Date.now() - t.getTime()) / 1000;
}

// 解析话题输入：按空白拆分，去掉开头的 #，去重、最多 5 个、每个不超过 12 字，
// 存成空格分隔的标签名（不含 #），展示时再补 # 前缀
function parseTags(input) {
  const tags = [];
  const seen = new Set();
  str(input).split(/\s+/).forEach(function (tok) {
    const name = tok.replace(/^#+/, '').trim();
    if (!name || name.length > 12 || seen.has(name)) return;
    seen.add(name);
    tags.push(name);
  });
  return tags.slice(0, 5).join(' ');
}

// 统计近 N 天未删除帖子的标签热度：返回 [{ name, count }] 按数量降序。
// 传 zone 时只统计该分区的帖子（交流区筛选行的热门段用，避免跨区标签点了筛不出内容）。
// 只聚合 tags 字段本身，不查询作者身份，匿名信息不会出现在结果里。
function hotTopics(days, limit, zone) {
  const rows = db.prepare(
    `SELECT IFNULL(tags, '') AS tags FROM posts
     WHERE deleted_at IS NULL AND created_at >= datetime('now', 'localtime', '-${days} day')${zone ? ' AND zone = ?' : ''}`
  ).all(...(zone ? [zone] : []));
  const counter = {};
  rows.forEach(function (r) {
    String(r.tags).split(/\s+/).forEach(function (t) { if (t) counter[t] = (counter[t] || 0) + 1; });
  });
  return Object.keys(counter)
    .map(name => ({ name, count: counter[name] }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
    .slice(0, limit);
}

// ===== 话题关注 =====
// 规范化话题名：trim、去开头 #、限 1-12 字；非法返回空串
function normalizeTopic(name) {
  const t = str(name).replace(/^#+/, '');
  return t && t.length <= 12 ? t : '';
}

// 标签整词匹配的 LIKE 参数（配合 (' ' || tags || ' ') LIKE ? ESCAPE '\' 使用）
function topicLikeParam(topic) {
  return '% ' + topic.replace(/[\\%_]/g, (m) => '\\' + m) + ' %';
}

// 用户已关注的话题名列表（按关注时间倒序）
function followedTopicNames(userId) {
  return db.prepare('SELECT topic FROM topic_follows WHERE user_id = ? ORDER BY id DESC').all(userId).map(r => r.topic);
}

// 关注后尚未查看的新帖，排除自己的帖子，整词匹配话题并按新帖数降序。
function followStats(userId) {
  return db.prepare(`
    SELECT tf.topic AS name, COUNT(p.id) AS newCount
    FROM topic_follows tf LEFT JOIN posts p
      ON p.deleted_at IS NULL AND p.user_id != tf.user_id
      AND p.id > tf.last_seen_post_id AND p.created_at >= tf.created_at
      AND (' ' || IFNULL(p.tags, '') || ' ') LIKE
        '% ' || replace(replace(replace(tf.topic, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || ' %' ESCAPE '\\'
    WHERE tf.user_id = ? GROUP BY tf.id, tf.topic
    ORDER BY newCount DESC, tf.id DESC
  `).all(userId);
}

// 相似帖子：优先共享话题，不足补同类型，再不足补同分区；排除当前帖，
// 按点赞+评论热度降序；只取标题/标签等展示字段，不含作者身份信息。
function similarPosts(post, limit) {
  const select = `
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM posts p
    WHERE p.id != ? AND p.deleted_at IS NULL`;
  const hot = 'ORDER BY (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) + (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) DESC, p.id DESC LIMIT 9';
  const seen = new Set();
  const result = [];
  const push = (rows) => rows.forEach(r => {
    if (!seen.has(r.id) && result.length < limit) { seen.add(r.id); result.push(r); }
  });
  const tags = String(post.tags || '').split(/\s+/).filter(Boolean);
  if (tags.length) {
    const ors = tags.map(() => `(' ' || IFNULL(p.tags, '') || ' ') LIKE ? ESCAPE '\\'`).join(' OR ');
    push(db.prepare(`${select} AND (${ors}) ${hot}`).all(post.id, ...tags.map(topicLikeParam)));
  }
  if (result.length < limit && post.post_type) {
    push(db.prepare(`${select} AND p.post_type = ? ${hot}`).all(post.id, post.post_type));
  }
  if (result.length < limit) {
    push(db.prepare(`${select} AND p.zone = ? ${hot}`).all(post.id, post.zone));
  }
  return result;
}

// 当前服务器本地时间，格式 YYYY-MM-DD HH:MM:SS（与投票时间一致，便于字符串比较）
function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// 把 datetime-local 输入（YYYY-MM-DDTHH:MM）转成统一时间格式 YYYY-MM-DD HH:MM:SS
// 用正则白名单 + Date 真实性校验，非法输入（不补零、13月、2月30日等）返回空串
function normalizeTime(v) {
  const s = str(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!m) return '';
  const year = +m[1], month = +m[2], day = +m[3], hour = +m[4], minute = +m[5], second = +(m[6] || '0');
  const d = new Date(year, month - 1, day, hour, minute, second);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day ||
      d.getHours() !== hour || d.getMinutes() !== minute || d.getSeconds() !== second) {
    return '';
  }
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] || '00'}`;
}

// 把 "YYYY-MM-DD HH:MM:SS" 转回 datetime-local 输入需要的 "YYYY-MM-DDTHH:MM"
function toLocal(t) {
  return typeof t === 'string' && t.length >= 16 ? t.slice(0, 16).replace(' ', 'T') : '';
}

// 判断投票状态：未开始 / 进行中 / 已结束（按服务器时间，字符串比较）
function voteStatus(vote) {
  const now = nowStr();
  if (now < vote.start_time) return 'pending';
  if (now <= vote.end_time) return 'active';
  return 'ended';
}

// 文件上传用内存存储（不落盘，直接交给 xlsx 解析），限制 5MB 防止内存被打满
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const publicDir = path.join(__dirname, 'public');
const scratchDir = databaseUrl && fs.mkdtempSync(path.join(os.tmpdir(), 'campus-'));
const uploadDir = path.join(scratchDir || process.env.DATA_DIR || publicDir, 'uploads');
const letterUploadDir = path.join(scratchDir || process.env.DATA_DIR || path.join(__dirname, 'db'), 'letter-attachments');
for (const dir of [uploadDir, letterUploadDir]) fs.mkdirSync(dir, { recursive: true });

let cloudStorage;
if (databaseUrl) {
  const { connect, createCloudStorage } = require('./db/cloud-storage');
  const pool = connect(databaseUrl);
  pool.on('error', error => console.error('[cloud-storage] Connection:', error.message));
  cloudStorage = createCloudStorage({ pool, db, scratchDir, uploadDir });
}

const imageExtensions = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

function createImageUpload(directory, filename) {
  return multer({
    storage: multer.diskStorage({ destination: directory, filename }),
    limits: { fileSize: 5 * 1024 * 1024, files: 9 },
    fileFilter: (req, file, cb) => {
      if (Object.hasOwn(imageExtensions, file.mimetype)) return cb(null, true);
      const error = new Error('仅支持 png / jpg / gif / webp 图片');
      error.code = 'INVALID_FILE_TYPE';
      cb(error);
    }
  });
}

const imageUpload = createImageUpload(uploadDir, (req, file, cb) => {
  cb(null, randomUUID() + imageExtensions[file.mimetype]);
});
const uploadLetterImages = createImageUpload(letterUploadDir, (req, file, cb) => {
  cb(null, randomUUID() + imageExtensions[file.mimetype]);
}).array('images', 9);

// 上传文件名来自程序生成，旧数据仍使用原有的单层 /uploads 路径。
const uploadFilename = /^[a-z0-9][a-z0-9._-]*\.[a-z0-9]+$/i;

function imageType(header) {
  const size = header.length;
  if (size >= 8 && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (size >= 3 && header[0] === 255 && header[1] === 216 && header[2] === 255) return 'image/jpeg';
  if (size >= 6 && ['GIF87a', 'GIF89a'].includes(header.toString('ascii', 0, 6))) return 'image/gif';
  if (size >= 12 && header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function storedImageType(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(12);
    return imageType(header.subarray(0, fs.readSync(fd, header, 0, header.length, 0)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function setImageHeaders(res, mime) {
  res.set({
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox"
  });
}

function sendCloudImage(req, res, next, area, name) {
  cloudStorage.readImage(req, area, name).then(content => {
    const mime = content && imageType(content);
    if (!mime) return res.sendStatus(404);
    setImageHeaders(res, mime);
    return res.send(content);
  }).catch(next);
}

function insertLetterImages(messageId, files) {
  if (!files || !files.length) return;
  const insert = db.prepare('INSERT INTO letter_images (message_id, file_path) VALUES (?, ?)');
  files.forEach(file => insert.run(messageId, file.filename));
}

// 按内容自动识别 CSV 编码：有 BOM 用 UTF-8；无 BOM 先按 UTF-8 解码，
// 出现替换字符（\uFFFD）说明不是 UTF-8，回退用 GBK（Excel 中文版「另存为 CSV」默认 ANSI/GBK）
function decodeText(buf) {
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
    return buf.toString('utf8');
  }
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('\uFFFD')) return utf8;
  return iconv.decode(buf, 'gbk');
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
// 通用静态资源只接受 public 的顶层文件，上传目录由独立路由控制。
const servePublicAsset = express.static(publicDir);
app.use((req, res, next) => {
  // 单段资源（/style.css 等）+ 字体目录（/fonts/**，霞鹜文楷本地自托管）
  if (!/^\/fonts\//.test(req.path) && !/^\/[a-z0-9_-]+\.[a-z0-9]+$/i.test(req.path)) return next();
  return servePublicAsset(req, res, next);
});
// 会话管理：持久化到 SQLite（服务重启不丢登录态），密钥支持环境变量覆盖
const SqliteSessionStore = require('./db/session-store');
if (cloudStorage) app.use(cloudStorage.middleware);
app.use(session({
  secret: process.env.SESSION_SECRET || 'campus-anonymous-platform-dev-secret',
  store: new SqliteSessionStore({ cloud: Boolean(cloudStorage) }),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24, sameSite: 'lax', secure: production } // 1 天
}));

app.get('/uploads/:name', (req, res, next) => {
  const name = req.params.name;
  if (!uploadFilename.test(name)) return res.sendStatus(404);

  const publicPath = '/uploads/' + name;
  const image = db.prepare(`
    SELECT EXISTS(SELECT 1 FROM letter_images WHERE file_path = ? COLLATE NOCASE) AS private_letter, (
      EXISTS(SELECT 1 FROM post_images WHERE file_path = ? COLLATE NOCASE)
      OR EXISTS(SELECT 1 FROM comment_images WHERE file_path = ? COLLATE NOCASE)
    ) AS visible
  `).get(publicPath, publicPath, publicPath);
  if (image.private_letter) return res.sendStatus(404);
  if (!image.visible) {
    res.set('Cache-Control', 'private, no-store');
    const user = req.session.user;
    if (!user || user.type !== 'student') return res.sendStatus(404);
    const owned = db.prepare(`
      SELECT 1 FROM post_drafts d, json_each(d.images) image
      WHERE d.user_id = ? AND d.published_post_id IS NULL AND image.value = ?
      UNION ALL
      SELECT 1 FROM student_notes n, json_each(n.images) image
      WHERE n.user_id = ? AND image.value = ?
      UNION ALL SELECT 1 FROM students WHERE id = ? AND profile_cover = ? LIMIT 1
    `).get(user.id, publicPath, user.id, publicPath, user.id, publicPath);
    if (!owned) return res.sendStatus(404);
  }
  if (cloudStorage) return sendCloudImage(req, res, next, 'uploads', name);
  const mime = storedImageType(path.join(uploadDir, name));
  if (!mime) return res.sendStatus(404);
  setImageHeaders(res, mime);
  return res.sendFile(name, { root: uploadDir });
});

// 渲染学生账户管理页（复用）
function renderAdminStudents(res, req, message, error) {
  const students = db.prepare('SELECT id, student_no, real_name, must_change_password FROM students ORDER BY id').all();
  res.render('admin-students', {
    user: req.session.user, title: '学生账号', students,
    message: message || null, error: error || null, initialPassword: STUDENT_INITIAL_PASSWORD
  });
}

// 渲染管理员账户管理页（复用）
function renderAdminAdmins(res, req, message, error) {
  const admins = db.prepare('SELECT * FROM admins ORDER BY id').all();
  res.render('admin-admins', {
    user: req.session.user, title: '管理员账号', admins,
    message: message || null, error: error || null
  });
}

// 安全的站内跳转：只允许以 / 开头的相对路径，拒绝含反斜杠（浏览器会当 / 解析），防止开放重定向
function safeRedirect(target, fallback) {
  return (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//') && !target.includes('\\')) ? target : fallback;
}

function postListSource(value) {
  const path = safeRedirect(value, '');
  if (!/^\/student(?:\/(?:search|featured|favorites|me(?:\/(?:posts|comments))?|zone\/(?:study|life)|tag\/[^/?#]+))?(?:\?|$)/.test(path)) return '';
  const url = new URL(path, 'http://localhost');
  url.searchParams.delete('partial');
  return url.pathname + url.search;
}

// 无 JavaScript 时的分页链接：保留当前筛选条件，仅递增页码。
function nextPostPage(source, page) {
  const path = postListSource(source) || '/student';
  const url = new URL(path, 'http://localhost');
  const current = Number.parseInt(page, 10);
  url.searchParams.set('page', String(Number.isInteger(current) && current >= 1 ? current + 1 : 2));
  return url.pathname + url.search;
}

function postDetailHref(id, source, hash = '', reported = false) {
  const params = new URLSearchParams();
  if (source) params.set('from', source);
  if (reported) params.set('reported', '1');
  return '/student/posts/' + id + (params.size ? '?' + params : '') + hash;
}

app.locals.postDetailHref = postDetailHref;
app.locals.nextPostPage = nextPostPage;
app.use((req,res,next) => {
  res.locals.adminSummary = {posts:0,reports:0,letters:0};
  if(req.session.user && req.session.user.type === 'admin' && req.path.startsWith('/admin') && req.path !== '/admin/login') {
    res.locals.adminSummary = {
      posts: db.prepare('SELECT COUNT(*) AS n FROM posts WHERE deleted_at IS NULL').get().n,
      reports: db.prepare("SELECT COUNT(*) AS n FROM reports WHERE status='pending'").get().n,
      letters: db.prepare("SELECT COUNT(*) AS n FROM letter_messages m JOIN letters l ON l.id=m.letter_id WHERE l.receiver_admin_id=? AND l.deleted_by_admin=0 AND m.sender_type='student' AND m.is_read=0").get(req.session.user.id).n
    };
  }
  next();
});
function loadStudentRail(res) {
  res.locals.railTopics = hotTopics(30, 5);
  const railStudy = zoneTopics('study');
  const railLife = zoneTopics('life');
  res.locals.railStarterTopics = [...new Set([...railStudy.slice(0, 4), ...railLife.slice(0, 4)])].map(name => ({ name }));
  res.locals.railAnnouncements = db.prepare('SELECT id, title, content, pinned, created_at FROM announcements ORDER BY id DESC LIMIT 3').all();
}

app.use((req, res, next) => {
  res.locals.postSource = req.method === 'GET' ? postListSource(req.originalUrl) : '';
  const channelRoute = ['/student','/student/zone/study','/student/zone/life','/student/featured'].includes(req.path);
  if (channelRoute && req.method === 'GET') {
    res.vary('X-Echo-Channel');
    if (req.get('X-Echo-Channel') === '1' && req.session.user?.type === 'student') {
      res.locals.channelOnly = true;
      res.set('Cache-Control','private, no-store');
      return next();
    }
  }
  res.locals.sidebarTopics = req.session.user && req.session.user.type === 'student' && req.path.startsWith('/student') && req.query.partial !== '1' && req.path !== '/student/topics/updates' ? followStats(req.session.user.id) : [];
  // 右侧栏统一数据（所有学生页与首页同款四块：我关注的话题 / 校园公告 / 热门话题 / 推荐关注话题）
  if (req.session.user && req.session.user.type === 'student' && req.method === 'GET' && req.path.startsWith('/student') && req.query.partial !== '1' && req.path !== '/student/topics/updates') {
    if (['/student', '/student/zone/study', '/student/zone/life', '/student/featured'].includes(req.path)) {
      res.locals.mobileUnread = studentNotificationCount(req.session.user.id);
    }
    loadStudentRail(res);
  }
  next();
});

// 帖子表情回应的六个可选表情（白名单，防止任意字符入库；顺序即页面展示顺序）
const REACTION_EMOJIS = ['😂', '❤️', '👍', '😮', '😢', '🔥'];

// 组装某帖子的表情回应数据：六个表情各自计数 + 当前用户已点选列表
function postReactionData(postId, userId) {
  const counts = {};
  REACTION_EMOJIS.forEach(function (e) { counts[e] = 0; });
  db.prepare('SELECT emoji, COUNT(*) AS c FROM post_reactions WHERE post_id = ? GROUP BY emoji').all(postId)
    .forEach(function (r) { if (counts[r.emoji] !== undefined) counts[r.emoji] = r.c; });
  const mine = db.prepare('SELECT emoji FROM post_reactions WHERE post_id = ? AND student_id = ?').all(postId, userId).map(r => r.emoji);
  return { counts, mine };
}

// 组装学生端帖子详情视图数据：只暴露必要字段，不把 user_id 传给视图层
function buildPostDetail(postId, user) {
  const rawPost = db.prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(postId);
  if (!rawPost) return null;
  const rawComments = db.prepare('SELECT * FROM comments WHERE post_id = ? AND deleted_at IS NULL ORDER BY id').all(postId);
  const postImages = db.prepare('SELECT file_path FROM post_images WHERE post_id = ? ORDER BY id').all(postId).map(r => r.file_path);
  const likeCount = db.prepare('SELECT COUNT(*) AS c FROM post_likes WHERE post_id = ?').get(postId).c;
  const favoriteCount = db.prepare('SELECT COUNT(*) AS c FROM post_favorites WHERE post_id = ?').get(postId).c;
  return {
    post: {
      id: rawPost.id, zone: rawPost.zone, title: rawPost.title, post_type: rawPost.post_type, help_status: rawPost.help_status, content: rawPost.content,
      is_anonymous: rawPost.is_anonymous, display_name: rawPost.display_name, avatar_key: rawPost.avatar_key, created_at: rawPost.created_at,
      tags: rawPost.tags, accepted_comment_id: rawPost.accepted_comment_id,
      images: postImages, like_count: likeCount, favorite_count: favoriteCount,
      liked_by_me: !!db.prepare('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, user.id),
      favorited_by_me: !!db.prepare('SELECT id FROM post_favorites WHERE post_id = ? AND user_id = ?').get(postId, user.id),
      reactions: postReactionData(postId, user.id)
    },
    isOwner: rawPost.user_id === user.id,
    comments: rawComments.map(c => ({
      id: c.id, content: c.content, is_anonymous: c.is_anonymous,
      display_name: c.display_name, avatar_key: c.avatar_key, is_admin_reply: c.is_admin_reply, created_at: c.created_at,
      is_accepted: rawPost.accepted_comment_id === c.id,
      images: db.prepare('SELECT file_path FROM comment_images WHERE comment_id = ? ORDER BY id').all(c.id).map(r => r.file_path),
      canDelete: !c.is_admin_reply && c.user_id === user.id
    }))
  };
}

// 组装管理员端帖子详情视图数据：绝不返回 user_id（匿名作者身份不可见）
function buildAdminPostDetail(postId) {
  const post = db.prepare('SELECT id, zone, title, post_type, help_status, content, is_anonymous, display_name, created_at FROM posts WHERE id = ? AND deleted_at IS NULL').get(postId);
  if (!post) return null;
  post.images = db.prepare('SELECT file_path FROM post_images WHERE post_id = ? ORDER BY id').all(postId).map(r => r.file_path);
  post.like_count = db.prepare('SELECT COUNT(*) AS c FROM post_likes WHERE post_id = ?').get(postId).c;
  post.favorite_count = db.prepare('SELECT COUNT(*) AS c FROM post_favorites WHERE post_id = ?').get(postId).c;
  const comments = db.prepare('SELECT id, content, is_anonymous, display_name, is_admin_reply, created_at FROM comments WHERE post_id = ? AND deleted_at IS NULL ORDER BY id').all(postId)
    .map(c => ({ ...c, images: db.prepare('SELECT file_path FROM comment_images WHERE comment_id = ? ORDER BY id').all(c.id).map(r => r.file_path) }));
  const isFeatured = !!db.prepare('SELECT id FROM featured WHERE post_id = ?').get(postId);
  return { post, comments, isFeatured };
}

const studentLetterScope = 'l.sender_user_id = ? AND l.deleted_by_student = 0';
const adminLetterScope = 'l.receiver_admin_id = ? AND l.deleted_by_admin = 0';

function readLetterMessages(letterId) {
  const attachments = db.prepare('SELECT id FROM letter_images WHERE message_id = ? ORDER BY id');
  return db.prepare('SELECT id, sender_type, content, is_anonymous, display_name, is_read, created_at FROM letter_messages WHERE letter_id = ? ORDER BY id').all(letterId)
    .map(message => ({ ...message, images: attachments.all(message.id).map(image => '/letters/attachments/' + image.id) }));
}

app.get('/letters/attachments/:id', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const user = req.session.user;
  if (!user || user.mustChangePassword || !['student', 'admin'].includes(user.type)) return res.sendStatus(403);
  const id = Number(req.params.id);
  if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(id) || id < 1) return res.sendStatus(404);

  const scope = user.type === 'student' ? studentLetterScope : adminLetterScope;
  const attachment = db.prepare(`
    SELECT i.file_path FROM letter_images i
    JOIN letter_messages m ON m.id = i.message_id
    JOIN letters l ON l.id = m.letter_id
    WHERE i.id = ? AND ${scope}
  `).get(id, user.id);
  if (!attachment) return res.sendStatus(403);

  // 旧信件图片留在原位置，通过同一个授权入口按需读取。
  const legacy = attachment.file_path.startsWith('/uploads/');
  const directory = legacy ? uploadDir : letterUploadDir;
  const filename = legacy ? attachment.file_path.slice('/uploads/'.length) : attachment.file_path;
  if (!uploadFilename.test(filename)) return res.sendStatus(404);
  if (cloudStorage) return sendCloudImage(req, res, next, legacy ? 'uploads' : 'letters', filename);
  const mime = storedImageType(path.join(directory, filename));
  if (!mime) return res.sendStatus(404);
  setImageHeaders(res, mime);
  return res.sendFile(filename, { root: directory, cacheControl: false, lastModified: false, acceptRanges: false });
});

// 组装学生端信件详情视图数据：只有写信学生本人可看，显式列字段不暴露内部外键
function buildStudentLetter(letterId, userId) {
  const letter = db.prepare(`
    SELECT l.id, l.category, l.is_anonymous, l.closed, l.created_at, a.display_name AS admin_display_name
    FROM letters l JOIN admins a ON a.id = l.receiver_admin_id
    WHERE l.id = ? AND ${studentLetterScope}
  `).get(letterId, userId);
  if (!letter) return null;
  const messages = readLetterMessages(letterId);
  const canReply = !letter.closed && messages.some(message => message.sender_type === 'admin');
  return { letter, messages, canReply };
}

// 组装管理员端信件详情视图数据：只有指定接收管理员本人可看，不查询写信学生真实身份
function buildAdminLetter(letterId, adminId) {
  const letter = db.prepare(`
    SELECT l.id, l.category, l.is_anonymous, l.closed, l.created_at,
      (SELECT display_name FROM letter_messages m WHERE m.letter_id = l.id AND m.sender_type = 'student' ORDER BY m.id ASC LIMIT 1) AS sender_display_name
    FROM letters l
    WHERE l.id = ? AND ${adminLetterScope}
  `).get(letterId, adminId);
  if (!letter) return null;
  return { letter, messages: readLetterMessages(letterId) };
}

// 首页：按登录角色跳转
app.get('/', (req, res) => {
  const user = req.session.user;
  if (user) {
    if (user.type === 'student') return res.redirect('/student');
    if (user.type === 'admin') return res.redirect('/admin');
  }
  res.redirect('/login');
});

// ===== 学生登录 =====
app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('login', { error: null, title: '学生登录', user: null });
});

app.post('/login', (req, res) => {
  const student_no = str(req.body.student_no);
  const password = str(req.body.password);
  if (!student_no || !password) {
    return res.render('login', { error: '请输入学号和密码', title: '学生登录', user: null });
  }
  const student = db.prepare('SELECT * FROM students WHERE student_no = ?').get(student_no);
  if (!student || !bcrypt.compareSync(password, student.password_hash)) {
    return res.render('login', { error: '学号或密码错误', title: '学生登录', user: null });
  }
  req.session.user = {
    type: 'student',
    id: student.id,
    studentNo: student.student_no,
    realName: student.real_name,
    nickname: student.nickname,
    mustChangePassword: !!student.must_change_password
  };
  if (student.must_change_password) return res.redirect('/change-password');
  res.redirect('/student');
});

// ===== 管理员登录 =====
app.get('/admin/login', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('admin-login', { error: null, title: '管理员登录', user: null });
});

app.post('/admin/login', (req, res) => {
  const username = str(req.body.username);
  const password = str(req.body.password);
  if (!username || !password) {
    return res.render('admin-login', { error: '请输入账号和密码', title: '管理员登录', user: null });
  }
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || admin.is_active !== 1 || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.render('admin-login', { error: '账号或密码错误，或账户已停用', title: '管理员登录', user: null });
  }
  req.session.user = {
    type: 'admin',
    id: admin.id,
    username: admin.username,
    role: admin.role,
    mustChangePassword: !!admin.must_change_password
  };
  if (admin.must_change_password) return res.redirect('/change-password');
  res.redirect('/admin');
});

// ===== 修改密码（只处理密码，网名另有独立入口 /change-nickname）=====
app.get('/change-password', (req, res) => {
  const user = req.session.user;
  if (!user) return res.redirect('/login');
  res.render('change-password', { user, error: null, title: user.mustChangePassword ? '首次登录设置' : '修改密码' });
});

app.post('/change-password', (req, res) => {
  const user = req.session.user;
  if (!user) return res.redirect('/login');

  const new_password = str(req.body.new_password);
  const confirm_password = str(req.body.confirm_password);

  if (new_password.length < 6) {
    return res.render('change-password', { user, error: '密码至少需要 6 位', title: user.mustChangePassword ? '首次登录设置' : '修改密码' });
  }
  if (new_password !== confirm_password) {
    return res.render('change-password', { user, error: '两次输入的密码不一致', title: user.mustChangePassword ? '首次登录设置' : '修改密码' });
  }

  const hash = bcrypt.hashSync(new_password, 10);

  if (user.type === 'student') {
    db.prepare('UPDATE students SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(hash, user.id);
  } else {
    db.prepare('UPDATE admins SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(hash, user.id);
  }

  req.session.user.mustChangePassword = false;

  if (user.type === 'student') {
    if (!str(user.nickname)) return res.redirect('/change-nickname');
    return res.redirect('/student');
  }
  return res.redirect('/admin');
});

// ===== 修改网名（匿名身份展示用，1-6 字）=====
app.get('/change-nickname', requireStudent, (req, res) => {
  const user = req.session.user;
  if (user.mustChangePassword) return res.redirect('/change-password');
  const first = !str(user.nickname);
  res.render('change-nickname', {
    user,
    error: null,
    first,
    title: first ? '设置网名' : '修改网名'
  });
});

app.post('/change-nickname', requireStudent, (req, res) => {
  const user = req.session.user;
  if (user.mustChangePassword) return res.redirect('/change-password');
  const nickname = str(req.body.nickname);
  const first = !str(user.nickname);

  const fail = (error) => res.render('change-nickname', {
    user, error, first, title: first ? '设置网名' : '修改网名'
  });

  if (!nickname) return fail('请填写网名');
  if (nickname.length > 6) return fail('网名不能超过 6 个字');

  db.prepare('UPDATE students SET nickname = ? WHERE id = ?').run(nickname, user.id);
  req.session.user.nickname = nickname;

  if (first) return res.redirect('/student');
  return res.redirect('/student/me?nickname=saved');
});

// ===== 学生端 - 首页与交流区 =====
function unreadLetterCount(userId) {
  return db.prepare(`
    SELECT COUNT(*) AS c FROM letter_messages m
    JOIN letters l ON l.id = m.letter_id
    WHERE l.sender_user_id = ? AND l.deleted_by_student = 0
      AND m.sender_type = 'admin' AND m.is_read = 0
  `).get(userId).c;
}
app.locals.unreadLetterCount = unreadLetterCount;

function studentNavigation(userId) {
  const unread = unreadLetterCount(userId);
  const activeVotes = db.prepare('SELECT title, start_time, end_time FROM votes ORDER BY end_time, id').all()
    .filter(vote => voteStatus(vote) === 'active');
  return { unread, activeVotes: activeVotes.length, homeVote: activeVotes[0] };
}

app.locals.studentNavigation = studentNavigation;

// 右侧卡片设置随学生账号保存，各页面共用。
app.get('/student/sidebar-settings', requireStudent, requirePasswordChanged, (req, res) => {
  const row = db.prepare('SELECT sidebar FROM student_preferences WHERE user_id = ?').get(req.session.user.id);
  let settings = {};
  try { settings = JSON.parse(row?.sidebar || '{}'); } catch (error) { settings = {}; }
  res.set('Cache-Control', 'private, no-store');
  res.json({
    order: Array.isArray(settings.order) ? settings.order.filter(key => typeof key === 'string') : [],
    collapsed: settings.collapsed && typeof settings.collapsed === 'object' && !Array.isArray(settings.collapsed) ? settings.collapsed : {}
  });
});

app.post('/student/sidebar-settings', requireStudent, requirePasswordChanged, (req, res) => {
  let settings;
  try { settings = JSON.parse(req.body.settings); } catch (error) {
    return res.status(400).json({ error: '设置格式不正确。' });
  }
  const validKeys = ['following', 'notes', 'drafts', 'announcements', 'topics', 'links', 'guide', 'recommend', 'zone-topics'];
  if (!settings || !Array.isArray(settings.order) || !settings.collapsed || typeof settings.collapsed !== 'object' || Array.isArray(settings.collapsed)) {
    return res.status(400).json({ error: '设置格式不正确。' });
  }
  const order = [...new Set(settings.order.filter(key => validKeys.includes(key)))];
  const collapsed = {};
  for (const key of validKeys) {
    if (typeof settings.collapsed[key] === 'boolean') collapsed[key] = settings.collapsed[key];
  }
  db.prepare(`
    INSERT INTO student_preferences (user_id, sidebar) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET sidebar = excluded.sidebar
  `).run(req.session.user.id, JSON.stringify({ order, collapsed }));
  res.json({ ok: true });
});

// 手机频道复用首屏模板，跳过桌面侧栏。普通链接仍返回完整页面。
function renderChannel(res, channel, title, data) {
  res.set('X-Echo-Channel', channel);
  res.set('X-Echo-Title', encodeURIComponent(title));
  res.set('X-Echo-Unread', String(studentNotificationCount(res.req.session.user.id)));
  return res.render('partials/channel-' + channel, data);
}
function attachImages(posts) {
  if (!posts.length) return;
  const byId = new Map(posts.map(p => [p.id,p]));
  for (const p of posts) p.images = [];
  const images = db.prepare(`SELECT post_id,file_path FROM post_images
    WHERE post_id IN (${posts.map(() => '?').join(',')}) ORDER BY id`).all(...byId.keys());
  for (const row of images) {
    const list = byId.get(row.post_id).images;
    if (list.length < 3) list.push(row.file_path);
  }
}

app.get('/student', requireStudent, requirePasswordChanged, (req, res) => {
  const feedPosts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.content, p.post_type, p.help_status, p.tags, p.display_name, p.avatar_key, p.created_at,
      (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_favorites pf WHERE pf.post_id = p.id) AS favorite_count,
      EXISTS(SELECT 1 FROM post_likes x WHERE x.post_id = p.id AND x.user_id = @uid) AS liked_by_me,
      EXISTS(SELECT 1 FROM post_favorites y WHERE y.post_id = p.id AND y.user_id = @uid) AS favorited_by_me
    FROM posts p WHERE p.deleted_at IS NULL
    ORDER BY p.created_at DESC, p.id DESC LIMIT 10
  `).all({ uid: req.session.user.id });
  attachImages(feedPosts);
  if (res.locals.channelOnly) return renderChannel(res,'home','平台首页',{feedPosts});
  const navigation = studentNavigation(req.session.user.id);
  // 近 30 天没有带标签的帖子时，首页列出预设话题供浏览。
  const homeTopics = hotTopics(30, 5);
  const studyTopics = zoneTopics('study');
  const lifeTopics = zoneTopics('life');
  const starterTopics = [...new Set([...studyTopics.slice(0, 4), ...lifeTopics.slice(0, 4)])]
    .map(name => ({ name }));
  // 首页和统一侧栏均展示最新 3 条公告。
  const announcements = db.prepare('SELECT id, title, content, pinned, created_at FROM announcements ORDER BY id DESC LIMIT 3').all();
  const followedTopics = followStats(req.session.user.id);
  // 信息流（IG 风格卡片）：最近 10 条帖子，含类型/标签/图片/互动数/我的点赞收藏状态。
  // 仅取展示字段，绝不取 user_id / 真实姓名 / 学号。
  res.render('student-home', {
    user: req.session.user, title: '平台首页', navigation, unreadLetters:navigation.unread, activeVotes:navigation.activeVotes,
    feedPosts, homeTopics, starterTopics, announcements, followedTopics
  });
});

// 列表排序白名单：仅调整 ORDER BY（URL 参数 sort：new / comments / likes）
const LIST_SORTS = {
  new: 'p.id DESC',
  comments: 'comment_count DESC, p.id DESC',
  likes: 'like_count DESC, p.id DESC'
};

// 搜索排序白名单：new=最新发帖在前；hot=「点赞 + 评论」热度在前
const SEARCH_SORTS = {
  new: 'p.id DESC',
  hot: '(SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) + (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) DESC, p.id DESC'
};

// 帖子内容类型（发帖必选其一；help 类型额外有已解决状态）。
// zones 表示该类型适用的分区：学习区没有「失物招领 / 二手」，属于生活区专属类型。
const POST_TYPES = [
  { value: 'discussion', label: '讨论', zones: ['study', 'life'] },
  { value: 'help', label: '求助', zones: ['study', 'life'] },
  { value: 'share', label: '分享', zones: ['study', 'life'] },
  { value: 'lost', label: '失物招领', zones: ['life'] },
  { value: 'secondhand', label: '二手', zones: ['life'] }
];
function postTypeLabel(v) {
  const t = POST_TYPES.find(x => x.value === v);
  return t ? t.label : '讨论';
}

// 列表分页：每页条数 + 解析页码（>=1）
const LIST_PAGE_SIZE = 10;
function listPage(req) {
  const p = parseInt(req.query.page, 10);
  const page = Number.isInteger(p) && p >= 1 ? p : 1;
  return { page, limit: LIST_PAGE_SIZE, offset: (page - 1) * LIST_PAGE_SIZE };
}

// 搜索关键词高亮：先把文本整体 HTML 转义，再把同样转义过的关键词包上 <mark>，
// 两步都转义，用户输入 <script> 之类内容也只会显示为文本，不会执行（防 XSS）。
// 挂在 app.locals 上，全部 EJS 视图可直接调用 highlight(text, q)。
app.locals.highlight = function (text, q) {
  const escHtml = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const escText = escHtml(text);
  const kw = str(q);
  if (!kw) return escText;
  const re = new RegExp(escHtml(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  return escText.replace(re, (m) => '<mark>' + m + '</mark>');
};
// 内容类型表与标签函数也挂到视图层（发帖选项 / 列表与详情的类型 chip 用）
app.locals.POST_TYPES = POST_TYPES;
app.locals.postTypeLabel = postTypeLabel;

// 列表组合筛选（zone / tag / search 三个列表共用）：
// 时间、有图、内容类型与发帖时选择的匿名/实名状态；不查询匿名用户的真实身份。
function listFilters(query) {
  const clauses = [];
  const params = [];
  const time = str(query.time);
  if (time === 'today') clauses.push("p.created_at >= datetime('now', 'localtime', 'start of day')");
  else if (time === 'yesterday') clauses.push("p.created_at >= datetime('now', 'localtime', 'start of day', '-1 day') AND p.created_at < datetime('now', 'localtime', 'start of day')");
  else if (time === 'week') clauses.push("p.created_at >= datetime('now', 'localtime', '-7 day')");
  if (str(query.image) === '1') clauses.push('EXISTS(SELECT 1 FROM post_images pi WHERE pi.post_id = p.id)');
  const identity = str(query.identity);
  if (identity === 'real' || identity === 'anonymous') { clauses.push('p.is_anonymous = ?'); params.push(identity === 'real' ? 0 : 1); }
  const type = str(query.type);
  if (POST_TYPES.some(t => t.value === type)) { clauses.push('p.post_type = ?'); params.push(type); }
  // 只看已解决：求助帖且已解决（solved=1 时叠加类型与状态条件）
  if (str(query.solved) === '1') {
    clauses.push("p.post_type = 'help'");
    clauses.push("p.help_status = 'solved'");
  }
  return { sql: clauses.length ? ' AND ' + clauses.join(' AND ') : '', params };
}

// 一次读取本页的互动状态和配图，供手机列表和追加页共用。
function attachFeedData(posts, uid) {
  if (!posts.length) return posts;
  const ids = posts.map(p => p.id);
  const rows = db.prepare(`
    SELECT p.id,
      (SELECT COUNT(*) FROM post_favorites f WHERE f.post_id = p.id) AS favorite_count,
      EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
      EXISTS(SELECT 1 FROM post_favorites f WHERE f.post_id = p.id AND f.user_id = ?) AS favorited_by_me,
      i.file_path
    FROM posts p LEFT JOIN post_images i ON i.post_id = p.id
    WHERE p.id IN (${ids.map(() => '?').join(',')})
    ORDER BY i.id
  `).all(uid, uid, ...ids);
  const byId = new Map(posts.map(p => [p.id, p]));
  for (const { id, file_path, ...state } of rows) {
    const post = byId.get(id);
    if (!post.images) Object.assign(post, state, { images: [] });
    if (file_path && post.images.length < 3) post.images.push(file_path);
  }
  return posts;
}

// 「加载更多」：返回只含帖子卡片 HTML 的 JSON（partial=1 时）
function sendPostItems(res, posts, extra, hasMore, partialView) {
  const view = Object.assign({ posts, postSource: res.locals.postSource }, extra || {});
  // 搜索页「加载更多」透传关键词，保证新追加的卡片同样高亮
  const q = res.req && res.req.query ? str(res.req.query.q) : '';
  if (q) view.hlQ = q;
  app.render(partialView || 'partials/post-items', view, (err, html) => {
    if (err) return res.status(500).send('渲染失败');
    res.json({ html, hasMore: !!hasMore });
  });
}

// 交流区帖子列表
app.get('/student/zone/:zone', requireStudent, requirePasswordChanged, (req, res) => {
  const zone = req.params.zone;
  if (zone !== 'study' && zone !== 'life') return res.redirect('/student');
  const sortParam = LIST_SORTS[str(req.query.sort)] ? str(req.query.sort) : 'new';
  const { page, limit, offset } = listPage(req);
  // 组合筛选：时间 / 有图 / 内容类型 / 话题（整词匹配，与标签页同款规则）
  const f = listFilters(req.query);
  const tag = str(req.query.tag).slice(0, 12);
  const tagSql = tag ? ` AND (' ' || IFNULL(p.tags, '') || ' ') LIKE ? ESCAPE '\\'` : '';
  const tagParam = tag ? '% ' + tag.replace(/[\\%_]/g, (m) => '\\' + m) + ' %' : null;
  const where = 'p.zone = ? AND p.deleted_at IS NULL' + f.sql + tagSql;
  const params = [zone].concat(f.params, tagParam ? [tagParam] : []);
  const total = db.prepare(`SELECT COUNT(*) AS c FROM posts p WHERE ${where}`).get(...params).c;
  // 与首页 IG 大卡同款字段：互动数 + 我是否已点赞/收藏 + 前 3 张图片
  const uid = req.session.user.id;
  const posts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM post_favorites pf WHERE pf.post_id = p.id) AS favorite_count,
      EXISTS(SELECT 1 FROM post_likes x WHERE x.post_id = p.id AND x.user_id = ?) AS liked_by_me,
      EXISTS(SELECT 1 FROM post_favorites y WHERE y.post_id = p.id AND y.user_id = ?) AS favorited_by_me
    FROM posts p
    WHERE ${where}
    ORDER BY ${LIST_SORTS[sortParam]}
    LIMIT ? OFFSET ?
  `).all(uid, uid, ...params, limit, offset);
  attachImages(posts);
  if (res.locals.channelOnly) return renderChannel(res,'zone',ZONE_NAMES[zone],{zone,posts,total,page,hasMore:page * limit < total});
  const hasMore = page * limit < total;
  if (req.query.partial === '1') return sendPostItems(res, posts, {}, hasMore, 'partials/ig-cards');
  // 话题筛选行：管理员设置的话题在前（按维护顺序），其余近 30 天热门话题按帖子数排在后面
  const presetTopics = zoneTopics(zone);
  const presetSet = new Set(presetTopics);
  const extraTopics = hotTopics(30, 50, zone).filter(t => !presetSet.has(t.name)).slice(0, 6);
  res.render('zone-list', {
    user: req.session.user, title: ZONE_NAMES[zone], zone, posts, total, sort: sortParam,
    filters: { time: str(req.query.time), image: str(req.query.image), identity: ['real','anonymous'].includes(req.query.identity) ? req.query.identity : '', type: str(req.query.type), tag, solved: str(req.query.solved) },
    presetTopics, extraTopics,
    page, hasMore
  });
});

// 帖子搜索 / 按分区筛选：同时匹配标题、正文、话题标签，支持「最新 / 最热」排序
app.get('/student/search', requireStudent, requirePasswordChanged, (req, res) => {
  const q = str(req.query.q);
  const zone = (req.query.zone === 'study' || req.query.zone === 'life') ? req.query.zone : '';
  const sortParam = SEARCH_SORTS[str(req.query.sort)] ? str(req.query.sort) : 'new';
  // 转义 LIKE 通配符，避免用户输入的 % / _ / \ 影响匹配
  const like = '%' + q.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
  const { page, limit, offset } = listPage(req);
  const match = `(p.title LIKE ? ESCAPE '\\' OR p.content LIKE ? ESCAPE '\\' OR IFNULL(p.tags, '') LIKE ? ESCAPE '\\')`;
  // 组合筛选：时间 / 有图 / 内容类型（与排序、分区筛选可叠加）
  const f = listFilters(req.query);
  const total = db.prepare(`
    SELECT COUNT(*) AS c FROM posts p
    WHERE p.deleted_at IS NULL AND ${match}${f.sql}
      AND (? = '' OR p.zone = ?)
  `).get(like, like, like, ...f.params, zone, zone).c;
  const posts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM posts p
    WHERE p.deleted_at IS NULL
      AND ${match}${f.sql}
      AND (? = '' OR p.zone = ?)
    ORDER BY ${SEARCH_SORTS[sortParam]}
    LIMIT ? OFFSET ?
  `).all(like, like, like, ...f.params, zone, zone, limit, offset);
  const hasMore = page * limit < total;
  attachFeedData(posts, req.session.user.id);
  if (req.query.partial === '1') return sendPostItems(res, posts, { showZone: true }, hasMore);
  res.render('search', {
    user: req.session.user, title: '搜索帖子', q, zone, posts, total, sort: sortParam,
    filters: { time: str(req.query.time), image: str(req.query.image), identity: ['real','anonymous'].includes(req.query.identity) ? req.query.identity : '', type: str(req.query.type), solved: str(req.query.solved) },
    hotWords: hotTopics(7, 8),
    page, hasMore
  });
});

// 话题标签聚合页：展示带该话题的全部帖子（标签匹配按整词：前后补空格做 LIKE）
app.get('/student/tag/:name', requireStudent, requirePasswordChanged, (req, res) => {
  const name = str(req.params.name);
  if (!name) return res.redirect('/student');
  // 只在打开完整、未筛选的第一页时清除这个话题的提示。
  if (!req.query.partial && !req.query.time && !req.query.image && !req.query.identity && (!req.query.page || req.query.page === '1')) {
    const latest = db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM posts WHERE deleted_at IS NULL AND (' ' || IFNULL(tags, '') || ' ') LIKE ? ESCAPE '\\'").get(topicLikeParam(name));
    db.prepare('UPDATE topic_follows SET last_seen_post_id = MAX(last_seen_post_id, ?) WHERE user_id = ? AND topic = ?').run(latest.id, req.session.user.id, name);
    res.locals.sidebarTopics = followStats(req.session.user.id);
  }
  const like = '%' + name.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
  const { page, limit, offset } = listPage(req);
  const padded = `(' ' || IFNULL(p.tags, '') || ' ') LIKE ? ESCAPE '\\'`;
  // 话题页不出现区域与内容类型，只叠加时间、图片及公开发布身份。
  const f = listFilters({ time: req.query.time, image: req.query.image, identity: req.query.identity });
  const tagWhere = `p.deleted_at IS NULL AND ${padded}` + f.sql;
  const tagParams = [topicLikeParam(name)].concat(f.params);
  const total = db.prepare(`
    SELECT COUNT(*) AS c FROM posts p
    WHERE ${tagWhere}
  `).get(...tagParams).c;
  const posts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM posts p
    WHERE ${tagWhere}
    ORDER BY p.id DESC
    LIMIT ? OFFSET ?
  `).all(...tagParams, limit, offset);
  const hasMore = page * limit < total;
  attachFeedData(posts, req.session.user.id);
  if (req.query.partial === '1') return sendPostItems(res, posts, { showZone: true }, hasMore);
  res.render('tag-list', {
    user: req.session.user, title: '#' + name, tagName: name, posts, total,
    filters: { time: ['today', 'yesterday', 'week'].includes(req.query.time) ? req.query.time : '', image: req.query.image === '1' ? '1' : '', identity: ['real','anonymous'].includes(req.query.identity) ? req.query.identity : '' },
    isFollowing: followedTopicNames(req.session.user.id).includes(name),
    currentUrl: req.originalUrl,
    page, hasMore
  });
});

// 话题广场：管理员设置的话题（按维护顺序）+ 其余热门话题（近 30 天按帖子数排序）
app.get('/student/topics/updates', requireStudent, requirePasswordChanged, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ topics: followStats(req.session.user.id) });
});
function topicDirectory() {
  const hot = hotTopics(30, 200);
  const countMap = new Map(hot.map(topic => [topic.name, topic.count]));
  const withCount = names => names.map(name => ({ name, count: countMap.get(name) || 0 }));
  const studyNames = zoneTopics('study');
  const lifeNames = zoneTopics('life');
  const presetNames = new Set([].concat(studyNames, lifeNames));
  const moreTopics = hot.filter(topic => !presetNames.has(topic.name)).slice(0, 24);
  const visibleNames = new Set([...presetNames, ...moreTopics.map(topic => topic.name)]);
  return {
    studyTopics: withCount(studyNames),
    lifeTopics: withCount(lifeNames),
    hotTopics: hot.filter(topic => visibleNames.has(topic.name))
  };
}

app.get('/student/topics', requireStudent, requirePasswordChanged, (req, res) => {
  // 顶部分类标签：全部话题 / 学习 / 生活 / 我的关注（非法值回退全部）
  const TOPIC_GROUPS = ['all', 'study', 'life', 'followed'];
  const activeGroup = TOPIC_GROUPS.includes(req.query.group) ? req.query.group : 'all';
  res.render('topics', {
    user: req.session.user, title: '话题',
    ...topicDirectory(), expandedHot: req.query.hot === 'all',
    followedSet: followedTopicNames(req.session.user.id), activeGroup
  });
});

// 关注 / 取消关注话题（单用户上限 50 个；redirect 隐藏字段安全回跳）
app.post('/student/topics/:name/follow', requireStudent, requirePasswordChanged, (req, res) => {
  const name = normalizeTopic(req.params.name);
  const ajax = req.get('X-Requested-With') === 'XMLHttpRequest';
  if (!name && ajax) return res.status(400).json({ error: '话题名称无效。' });
  if (name) {
    const uid = req.session.user.id;
    const cnt = db.prepare('SELECT COUNT(*) AS c FROM topic_follows WHERE user_id = ?').get(uid).c;
    const existing = db.prepare('SELECT 1 FROM topic_follows WHERE user_id = ? AND topic = ?').get(uid, name);
    if (cnt >= 50 && !existing && ajax) return res.status(409).json({ error: '最多关注 50 个话题，请先取消其他关注。' });
    if (cnt < 50 && !existing) db.prepare('INSERT OR IGNORE INTO topic_follows (user_id, topic) VALUES (?, ?)').run(uid, name);
  }
  if (ajax) return res.json({ following: true });
  res.redirect(safeRedirect(req.body.redirect, '/student/topics'));
});

app.post('/student/topics/:name/unfollow', requireStudent, requirePasswordChanged, (req, res) => {
  const name = normalizeTopic(req.params.name);
  const ajax = req.get('X-Requested-With') === 'XMLHttpRequest';
  if (!name && ajax) return res.status(400).json({ error: '话题名称无效。' });
  if (name) db.prepare('DELETE FROM topic_follows WHERE user_id = ? AND topic = ?').run(req.session.user.id, name);
  if (ajax) return res.json({ following: false });
  res.redirect(safeRedirect(req.body.redirect, '/student/topics'));
});

// 发布帖子页
const documents = require('./lib/post-files');
documents.register(app, db, [requireStudent, requirePasswordChanged]);
require('./lib/student-personalization')(app, db, [requireStudent, requirePasswordChanged], imageUpload, cleanupUploadedFiles, parseTags);
app.post('/student/avatar', requireStudent, requirePasswordChanged, (req, res) => {
  const personal = str(req.body.personal_avatar), anonymous = str(req.body.anonymous_avatar);
  if (!avatars.valid(personal) || !avatars.valid(anonymous)) return res.status(400).send('请选择有效的系统头像');
  db.prepare('UPDATE students SET personal_avatar=?, anonymous_avatar=? WHERE id=?').run(personal, anonymous, req.session.user.id);
  req.session.user.personalAvatar = personal;
  req.session.user.anonymousAvatar = anonymous;
  res.redirect('/student/me?avatar=saved');
});
app.get('/student/posts/new', requireStudent, requirePasswordChanged, (req, res) => {
  const draft = req.query.draft ? db.prepare('SELECT * FROM post_drafts WHERE id=? AND user_id=? AND published_post_id IS NULL').get(Number(req.query.draft) || 0, req.session.user.id) : null;
  if (req.query.draft && !draft) return res.status(404).send('草稿不存在或已发布');
  const zone = draft ? draft.zone : req.query.zone === 'life' ? 'life' : 'study';
  const fromHome = req.query.from === 'home';
  res.render('create-post', {
    user: req.session.user, title: '发布帖子', zone, error: null,
    values: draft || { title: '', content: '', tags: '', post_type: '', help_solved: '', is_anonymous: true }, draft,
    zoneTopics: { study: zoneTopics('study'), life: zoneTopics('life') },
    fromHome, backHref: fromHome ? '/student' : '/student/zone/' + zone
  });
});

// 创建帖子（支持最多 9 张图片）
app.post('/student/posts', requireStudent, requirePasswordChanged, imageUpload.array('images', 9), (req, res, next) => {
  publishStudentPost(req, res).catch(next);
});

async function publishStudentPost(req, res) {
  const zone = str(req.body.zone);
  const fromHome = req.body.from === 'home';
  const title = str(req.body.title);
  const content = str(req.body.content);
  const is_anonymous = str(req.body.is_anonymous) === '1' ? 1 : 0;
  const draft = req.body.draft_id ? db.prepare('SELECT * FROM post_drafts WHERE id=? AND user_id=? AND published_post_id IS NULL').get(Number(req.body.draft_id) || 0, req.session.user.id) : null;
  const files = documents.selection(db, req, draft);
  let retainedImages = [];
  // 校验失败时回显用户已输入的内容，避免重填
  const values = { title, content, tags: str(req.body.tags), post_type: str(req.body.post_type), help_solved: str(req.body.help_solved), is_anonymous: !!is_anonymous };
  const renderError = (msg, z) => {
    const hadImages = req.files && req.files.length > 0;
    cleanupUploadedFiles(req);
    loadStudentRail(res);
    res.render('create-post', {
      user: req.session.user, title: '发布帖子', zone: z,
      selectedFiles: files || [], error: msg + (hadImages ? '。请重新选择附件。' : ''), values, draft: draft ? { ...draft, version: Number(req.body.draft_version) || draft.version, images: JSON.stringify(retainedImages) } : null,
      zoneTopics: { study: zoneTopics('study'), life: zoneTopics('life') },
      fromHome, backHref: fromHome ? '/student' : '/student/zone/' + z
    });
  };

  if (req.body.draft_id && (!draft || Number(req.body.draft_version) !== draft.version)) return renderError('草稿已更新或发布，请先打开最新草稿再发布', zone);
  if (!files) return renderError('附件已失效，请重新添加', zone);
  try { retainedImages = JSON.parse(req.body.draft_images || '[]'); } catch { return renderError('附件信息不正确', zone); }
  if (!Array.isArray(retainedImages) || retainedImages.some(p => !draft || !JSON.parse(draft.images).includes(p))) return renderError('附件不属于当前草稿', zone);
  if (retainedImages.length + (req.files || []).length > 9) return renderError('最多添加 9 张图片', zone);
  if (zone !== 'study' && zone !== 'life') {
    return renderError('请选择发布区域', 'study');
  }
  if (title.length > 40) {
    return renderError('标题不能超过 40 个字，当前 ' + title.length + ' 个字', zone);
  }
  if (!content) {
    return renderError('内容不能为空', zone);
  }
  if (content.length > 800) {
    return renderError('内容不能超过 800 字', zone);
  }

  let tags = parseTags(req.body.tags);
  if (!tags) {
    const candidates = [...zoneTopics(zone), ...zoneTopics(zone === 'study' ? 'life' : 'study')];
    const recommendations = await recommendTopics(title, content, candidates);
    const currentTopics = new Set([...zoneTopics('study'), ...zoneTopics('life')]);
    tags = recommendations.filter(topic => currentTopics.has(topic)).join(' ');
    if (draft && !db.prepare('SELECT 1 FROM post_drafts WHERE id=? AND user_id=? AND version=? AND published_post_id IS NULL').get(draft.id, req.session.user.id, draft.version)) {
      return renderError('草稿已更新或发布，请先打开最新草稿再发布', zone);
    }
  }

  // 频率限制：距上一条帖子不足冷却时间
  const lastPost = db.prepare('SELECT created_at FROM posts WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(req.session.user.id);
  if (lastPost && secondsSince(lastPost.created_at) < POST_COOLDOWN_SECONDS) {
    return renderError('发布帖子需间隔 15 秒，请稍后再试', zone);
  }
  // 重复内容拦截：近窗口内同用户标题与正文一致（归一化后比较，未删除帖子）
  const recentPosts = db.prepare(
    `SELECT title, content FROM posts
     WHERE user_id = ? AND deleted_at IS NULL
       AND created_at >= datetime('now', 'localtime', '-${DUPLICATE_WINDOW_MINUTES} minute')
     ORDER BY id DESC`
  ).all(req.session.user.id);
  const nTitle = normalizeText(title);
  const nContent = normalizeText(content);
  if (recentPosts.some(p => normalizeText(p.title) === nTitle && normalizeText(p.content) === nContent)) {
    return renderError('你刚刚发过相似内容', zone);
  }

  const display_name = is_anonymous ? (req.session.user.nickname || '匿名') : req.session.user.realName;
  // 内容类型白名单；「已解决」状态仅对求助类型生效
  const post_type = POST_TYPES.some(t => t.value === str(req.body.post_type)) ? str(req.body.post_type) : 'discussion';
  const help_status = (post_type === 'help' && str(req.body.help_solved) === '1') ? 'solved' : 'open';
  db.exec('BEGIN IMMEDIATE');
  let result;
  try {
  result = db.prepare('INSERT INTO posts (user_id, zone, title, content, is_anonymous, display_name, tags, post_type, help_status, avatar_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(req.session.user.id, zone, title, content, is_anonymous, display_name, tags, post_type, help_status, is_anonymous ? (req.session.user.anonymousAvatar || 'planet') : (req.session.user.personalAvatar || 'initial'));
  // 保存图片路径（相对 public 目录）
  if (retainedImages.length || (req.files && req.files.length)) {
    const ins = db.prepare('INSERT INTO post_images (post_id, file_path) VALUES (?, ?)');
    retainedImages.forEach(p => ins.run(result.lastInsertRowid, p));
    (req.files || []).forEach(f => ins.run(result.lastInsertRowid, '/uploads/' + f.filename));
  }
  documents.attach(db, files, draft?.id || null, result.lastInsertRowid);
  if (draft) db.prepare('UPDATE post_drafts SET published_post_id=? WHERE id=? AND user_id=?').run(result.lastInsertRowid, draft.id, req.session.user.id);
  db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); cleanupUploadedFiles(req); throw error; }
  req.session.publishedPost = result.lastInsertRowid;
  res.redirect(postDetailHref(result.lastInsertRowid, fromHome ? '/student' : ''));
}

function renderStudentPost(req, res, detail, error = null, commentValues = { content: '', anonymous: true }) {
  const source = postListSource(str(req.query.from));
  const path = source.split('?')[0];
  const names = {
    '/student': '首页',
    '/student/search': '搜索结果',
    '/student/featured': '精选',
    '/student/favorites': '我的收藏',
    '/student/me': '我的',
    '/student/me/posts': '我的帖子',
    '/student/me/comments': '我的评论',
    '/student/zone/study': '学习交流区',
    '/student/zone/life': '生活交流区'
  };
  const backLabel = '返回' + (names[path] || (path.startsWith('/student/tag/') ? '话题' : '交流区'));
  const backHref = source ? source + (path === '/student/me/comments' ? '' : '#thread-' + detail.post.id) : '/student/zone/' + detail.post.zone;
  const postQuery = source ? '?' + new URLSearchParams({ from: source }) : '';
  const published = req.session.publishedPost === detail.post.id;
  if (published) delete req.session.publishedPost;
  return res.render('post-detail', { published,
    user: req.session.user, title: '帖子详情', post: detail.post, isOwner: detail.isOwner,
    comments: detail.comments, similarPosts: attachFeedData(similarPosts(detail.post, 3), req.session.user.id),
    error, commentValues, source, backLabel, backHref, postQuery
  });
}

// 帖子详情
app.get('/student/posts/:id', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const detail = buildPostDetail(id, req.session.user);
  if (!detail) return res.status(404).render('status', { user: req.session.user, title: '帖子不存在', explanation: '帖子可能已被删除，也可能是链接已失效。', returnHref: '/student/zone/study', returnLabel: '返回交流' });
  return renderStudentPost(req, res, detail);
});

// 求助帖作者切换「已解决」状态（仅作者本人可操作，仅 help 类型；可来回切换便于误操作撤销）
app.post('/student/posts/:id/solve', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id, user_id, post_type, help_status FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post || post.user_id !== req.session.user.id) return res.status(404).send('帖子不存在');
  if (post.post_type === 'help') {
    if (post.help_status === 'solved') {
      // 切回未解决时同步清空最佳回答，避免「未解决却挂着最佳回答」
      db.prepare("UPDATE posts SET help_status = 'open', accepted_comment_id = NULL WHERE id = ?").run(id);
    } else {
      db.prepare("UPDATE posts SET help_status = 'solved' WHERE id = ?").run(id);
    }
  }
  res.redirect(postDetailHref(id, postListSource(str(req.query.from))));
});

// 采纳 / 取消采纳最佳回答（仅求助帖作者；学生评论与管理员回复均可被采纳；重复点同一条即取消）
app.post('/student/posts/:id/accept', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id, user_id, post_type, help_status, accepted_comment_id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post || post.user_id !== req.session.user.id) return res.status(404).send('帖子不存在');
  if (post.post_type !== 'help') return res.status(400).send('仅求助帖可以采纳最佳回答');
  const commentId = parseInt(req.body.comment_id, 10);
  const comment = commentId ? db.prepare('SELECT id FROM comments WHERE id = ? AND post_id = ? AND deleted_at IS NULL').get(commentId, id) : null;
  if (!comment) return res.status(400).send('评论不存在或已被删除');
  if (post.accepted_comment_id === commentId) {
    // 取消采纳：清空最佳回答并恢复待解决
    db.prepare("UPDATE posts SET accepted_comment_id = NULL, help_status = 'open' WHERE id = ?").run(id);
  } else {
    db.prepare("UPDATE posts SET accepted_comment_id = ?, help_status = 'solved' WHERE id = ?").run(commentId, id);
  }
  res.redirect(safeRedirect(str(req.body.redirect), postDetailHref(id, postListSource(str(req.query.from)))));
});

// 发表评论（支持最多 9 张图片）
app.post('/student/posts/:id/comments', requireStudent, requirePasswordChanged, imageUpload.array('images', 9), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const content = str(req.body.content);
  const is_anonymous = str(req.body.is_anonymous) === '1' ? 1 : 0;
  const detail = buildPostDetail(id, req.session.user);
  if (!detail) return res.status(404).send('帖子不存在');
  const renderCommentError = (msg) => {
    const hadImages = req.files && req.files.length > 0;
    cleanupUploadedFiles(req);
    loadStudentRail(res);
    return renderStudentPost(req, res, detail, msg + (hadImages ? '。请重新选择附件。' : ''), {
      content: req.body.content || '', anonymous: !!is_anonymous
    });
  };

  if (!content) {
    return renderCommentError('评论内容不能为空');
  }
  if (content.length > 300) {
    return renderCommentError('评论内容不能超过 300 字');
  }
  // 频率限制：距上一条评论不足冷却时间
  const lastComment = db.prepare('SELECT created_at FROM comments WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(req.session.user.id);
  if (lastComment && secondsSince(lastComment.created_at) < COMMENT_COOLDOWN_SECONDS) {
    return renderCommentError('评论太频繁，请稍后再试');
  }
  // 重复内容拦截：本帖近窗口内同用户评论内容一致（归一化后比较）
  const recentComments = db.prepare(
    `SELECT content FROM comments
     WHERE post_id = ? AND user_id = ? AND deleted_at IS NULL
       AND created_at >= datetime('now', 'localtime', '-${DUPLICATE_WINDOW_MINUTES} minute')
     ORDER BY id DESC`
  ).all(id, req.session.user.id);
  const nContent = normalizeText(content);
  if (recentComments.some(c => normalizeText(c.content) === nContent)) {
    return renderCommentError('你刚刚发过相同评论');
  }

  const display_name = is_anonymous ? (req.session.user.nickname || '匿名') : req.session.user.realName;
  const result = db.prepare('INSERT INTO comments (post_id, user_id, content, is_anonymous, display_name, is_admin_reply, avatar_key) VALUES (?, ?, ?, ?, ?, 0, ?)')
    .run(id, req.session.user.id, content, is_anonymous, display_name, is_anonymous ? (req.session.user.anonymousAvatar || 'planet') : (req.session.user.personalAvatar || 'initial'));
  if (req.files && req.files.length) {
    const ins = db.prepare('INSERT INTO comment_images (comment_id, file_path) VALUES (?, ?)');
    req.files.forEach(f => ins.run(result.lastInsertRowid, '/uploads/' + f.filename));
  }
  res.redirect(postDetailHref(id, postListSource(str(req.query.from)), '#comments'));
});

// 删除自己的帖子（连带删除评论、同步移除精选）
app.post('/student/posts/:id/delete', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (post && post.user_id === req.session.user.id) {
    db.prepare("UPDATE posts SET deleted_at = datetime('now','localtime') WHERE id = ? AND deleted_at IS NULL").run(id);
    db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE post_id = ? AND deleted_at IS NULL").run(id);
    db.prepare('DELETE FROM featured WHERE post_id = ?').run(id);
  }
  res.redirect('/student');
});

// 删除自己的评论
app.post('/student/comments/:id/delete', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const comment = db.prepare('SELECT * FROM comments WHERE id = ? AND deleted_at IS NULL').get(id);
  if (comment && comment.user_id === req.session.user.id) {
    db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE id = ?").run(id);
    // 若删除的评论是该帖采纳的最佳回答，同步解除采纳并恢复待解决
    db.prepare("UPDATE posts SET accepted_comment_id = NULL, help_status = 'open' WHERE id = ? AND accepted_comment_id = ? AND post_type = 'help'").run(comment.post_id, id);
    return res.redirect(postDetailHref(comment.post_id, postListSource(str(req.query.from)), '#comments'));
  }
  res.redirect('/student');
});

// 点赞 / 取消点赞（一人一赞，重复点击取消）
app.post('/student/posts/:id/like', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).send('帖子不存在');
  const existing = db.prepare('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?').get(id, req.session.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(id, req.session.user.id);
  } else {
    db.prepare('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)').run(id, req.session.user.id);
  }
  res.redirect(safeRedirect(str(req.body.redirect), '/student/posts/' + id));
});

// 收藏 / 取消收藏（学生个人收藏）
app.post('/student/posts/:id/favorite', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).send('帖子不存在');
  const existing = db.prepare('SELECT id FROM post_favorites WHERE post_id = ? AND user_id = ?').get(id, req.session.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_favorites WHERE post_id = ? AND user_id = ?').run(id, req.session.user.id);
  } else {
    db.prepare('INSERT INTO post_favorites (post_id, user_id) VALUES (?, ?)').run(id, req.session.user.id);
  }
  res.redirect(safeRedirect(str(req.body.redirect), '/student/posts/' + id));
});

// 返回列表时从数据库核对可见帖子的互动状态，不提交任何切换操作。
app.get('/api/student/post-states', requireStudent, requirePasswordChanged, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const ids = [...new Set(String(req.query.ids || '').split(',')
    .filter(id => /^[1-9][0-9]{0,14}$/.test(id)).map(Number))].slice(0, 100);
  if (!ids.length) return res.json({ ok: true, posts: [] });
  const uid = req.session.user.id;
  const posts = db.prepare(`
    SELECT p.id,
      EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked,
      EXISTS(SELECT 1 FROM post_favorites f WHERE f.post_id=p.id AND f.user_id=?) AS favorited,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id=p.id) AS likes,
      (SELECT COUNT(*) FROM post_favorites f WHERE f.post_id=p.id) AS favorites,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comments
    FROM posts p WHERE p.deleted_at IS NULL AND p.id IN (${ids.map(() => '?').join(',')})
  `).all(uid, uid, ...ids);
  res.json({ ok: true, posts });
});

// 点赞局部刷新 JSON 接口（前端 fetch 提交，成功后只切换图标与数字，页面不刷新）
app.post('/api/student/posts/:id/like', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).json({ ok: false });
  const existing = db.prepare('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?').get(id, req.session.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(id, req.session.user.id);
  } else {
    db.prepare('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)').run(id, req.session.user.id);
  }
  const count = db.prepare('SELECT COUNT(*) AS c FROM post_likes WHERE post_id = ?').get(id).c;
  res.json({ ok: true, active: !existing, count });
});

// 收藏局部刷新 JSON 接口（同上）
app.post('/api/student/posts/:id/favorite', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).json({ ok: false });
  const existing = db.prepare('SELECT id FROM post_favorites WHERE post_id = ? AND user_id = ?').get(id, req.session.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_favorites WHERE post_id = ? AND user_id = ?').run(id, req.session.user.id);
  } else {
    db.prepare('INSERT INTO post_favorites (post_id, user_id) VALUES (?, ?)').run(id, req.session.user.id);
  }
  const count = db.prepare('SELECT COUNT(*) AS c FROM post_favorites WHERE post_id = ?').get(id).c;
  res.json({ ok: true, active: !existing, count });
});

// 表情回应切换 JSON 接口：同一表情再点一次取消；返回六表情最新计数与当前用户已选列表
app.post('/api/student/posts/:id/react/:emoji', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const emoji = str(req.params.emoji);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).json({ ok: false });
  if (!REACTION_EMOJIS.includes(emoji)) return res.status(400).json({ ok: false });
  const existing = db.prepare('SELECT id FROM post_reactions WHERE post_id = ? AND student_id = ? AND emoji = ?')
    .get(id, req.session.user.id, emoji);
  if (existing) {
    db.prepare('DELETE FROM post_reactions WHERE id = ?').run(existing.id);
  } else {
    db.prepare('INSERT INTO post_reactions (post_id, student_id, emoji) VALUES (?, ?, ?)').run(id, req.session.user.id, emoji);
  }
  res.json({ ok: true, ...postReactionData(id, req.session.user.id) });
});
app.get('/student/favorites', requireStudent, requirePasswordChanged, (req, res) => {
  const { page, limit, offset } = listPage(req);
  const total = db.prepare(`
    SELECT COUNT(*) AS c FROM post_favorites f JOIN posts p ON p.id = f.post_id
    WHERE f.user_id = ? AND p.deleted_at IS NULL
  `).get(req.session.user.id).c;
  const posts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM post_favorites f
    JOIN posts p ON p.id = f.post_id
    WHERE f.user_id = ? AND p.deleted_at IS NULL
    ORDER BY f.id DESC
    LIMIT ? OFFSET ?
  `).all(req.session.user.id, limit, offset);
  const hasMore = page * limit < total;
  attachFeedData(posts, req.session.user.id);
  if (req.query.partial === '1') return sendPostItems(res, posts, { showZone: true }, hasMore);
  res.render('favorites', {
    user: req.session.user, title: '我的收藏', posts,
    page, hasMore
  });
});

// 举报帖子（同一学生对同一帖子只保留一条待处理举报）
app.post('/student/posts/:id/report', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const reason = str(req.body.reason);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!post) return res.status(404).send('帖子不存在');
  if (reason) {
    const existing = db.prepare("SELECT id FROM reports WHERE target_type='post' AND target_id=? AND reporter_user_id=? AND status='pending'").get(id, req.session.user.id);
    if (!existing) {
      db.prepare('INSERT INTO reports (target_type, target_id, reporter_user_id, reason) VALUES (?, ?, ?, ?)')
        .run('post', id, req.session.user.id, reason);
    }
  }
  res.redirect(postDetailHref(id, postListSource(str(req.query.from)), '', true));
});

// 举报评论
app.post('/student/comments/:id/report', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const reason = str(req.body.reason);
  const comment = db.prepare('SELECT post_id FROM comments WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!comment) return res.status(404).send('评论不存在');
  if (reason) {
    const existing = db.prepare("SELECT id FROM reports WHERE target_type='comment' AND target_id=? AND reporter_user_id=? AND status='pending'").get(id, req.session.user.id);
    if (!existing) {
      db.prepare('INSERT INTO reports (target_type, target_id, reporter_user_id, reason) VALUES (?, ?, ?, ?)')
        .run('comment', id, req.session.user.id, reason);
    }
  }
  res.redirect(postDetailHref(comment.post_id, postListSource(str(req.query.from)), '#comments', true));
});

// 精选专区（学生浏览，保留原始交流区域信息，按学习/生活筛选）
app.get('/student/featured', requireStudent, requirePasswordChanged, (req, res) => {
  const zone = (req.query.zone === 'study' || req.query.zone === 'life') ? req.query.zone : null;
  const { page, limit, offset } = listPage(req);
  let countSql = `
    SELECT COUNT(*) AS c FROM featured f JOIN posts p ON p.id = f.post_id
    WHERE p.deleted_at IS NULL`;
  const countParams = [];
  if (zone) { countSql += ' AND p.zone = ?'; countParams.push(zone); }
  const total = db.prepare(countSql).get(...countParams).c;

  let sql = `
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM featured f
    JOIN posts p ON p.id = f.post_id
    WHERE p.deleted_at IS NULL`;
  const params = [];
  if (zone) { sql += ' AND p.zone = ?'; params.push(zone); }
  sql += ' ORDER BY f.id DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  const featured = db.prepare(sql).all(...params);
  const hasMore = page * limit < total;
  attachFeedData(featured, req.session.user.id);
  if (res.locals.channelOnly) return renderChannel(res,'featured','精选',{featured,zone,page,hasMore});
  if (req.query.partial === '1') return sendPostItems(res, featured, { showZone: true, isFeatured: true }, hasMore);
  res.render('featured-list', {
    user: req.session.user, title: '精选', featured, zone,
    page, hasMore
  });
});

// ===== 学生 - 私密信件 =====

// 我的信件列表
app.get('/student/letters', requireStudent, requirePasswordChanged, (req, res) => {
  const letters = db.prepare(`
    SELECT l.id, l.category, l.closed, l.created_at, a.display_name AS admin_display_name,
      (SELECT COUNT(*) FROM letter_messages m WHERE m.letter_id = l.id AND m.sender_type = 'admin' AND m.is_read = 0) AS unread_count,
      (SELECT content FROM letter_messages m WHERE m.letter_id = l.id ORDER BY m.id DESC LIMIT 1) AS last_content,
      (SELECT created_at FROM letter_messages m WHERE m.letter_id = l.id ORDER BY m.id DESC LIMIT 1) AS last_time
    FROM letters l JOIN admins a ON a.id = l.receiver_admin_id
    WHERE l.sender_user_id = ? AND l.deleted_by_student = 0
    ORDER BY l.id DESC
  `).all(req.session.user.id);
  res.render('student-letters', { user: req.session.user, title: '信件', letters });
});

function renderNewLetter(req, res, error = null, status = 200) {
  const admins = db.prepare('SELECT id, display_name FROM admins WHERE is_active = 1 ORDER BY id').all();
  const body = req.body || {};
  const values = {
    receiver: str(body.receiver_admin_id),
    category: str(body.category),
    content: typeof body.content === 'string' ? body.content : '',
    anonymous: req.method === 'GET' || body.is_anonymous === '1'
  };
  res.status(status).render('letter-new', { user: req.session.user, title: '写信', admins, categories: LETTER_CATEGORIES, error, values });
}

app.get('/student/letters/new', requireStudent, requirePasswordChanged, (req, res) => renderNewLetter(req, res));

app.post('/student/letters', requireStudent, requirePasswordChanged, (req, res, next) => {
  uploadLetterImages(req, res, (err) => {
    if (!err) return next();
    const message = imageUploadMessage(err);
    if (!message) return next(err);
    return renderNewLetter(req, res, message + '。请重新选择附件。', 400);
  });
}, (req, res) => {
  const receiver_admin_id = parseInt(str(req.body.receiver_admin_id), 10);
  const category = str(req.body.category);
  const content = str(req.body.content);
  const is_anonymous = str(req.body.is_anonymous) === '1' ? 1 : 0;
  const renderErr = (error) => {
    const hadImages = req.files && req.files.length > 0;
    cleanupUploadedFiles(req);
    return renderNewLetter(req, res, error + (hadImages ? '。请重新选择附件。' : ''), 400);
  };

  if (!db.prepare('SELECT id FROM admins WHERE id = ? AND is_active = 1').get(receiver_admin_id)) {
    return renderErr('请选择收信人');
  }
  if (!LETTER_CATEGORIES.includes(category)) {
    return renderErr('请选择类别');
  }
  if (!content) return renderErr('请填写正文');
  if (content.length > LETTER_CONTENT_MAX) return renderErr('正文不能超过 ' + LETTER_CONTENT_MAX + ' 字');
  if (req.files?.some(file => !storedImageType(file.path))) return renderErr('无法识别附件图片');

  const display_name = is_anonymous ? (req.session.user.nickname || '匿名') : req.session.user.realName;
  db.exec('BEGIN');
  try {
    const r = db.prepare('INSERT INTO letters (sender_user_id, receiver_admin_id, category, is_anonymous) VALUES (?, ?, ?, ?)')
      .run(req.session.user.id, receiver_admin_id, category, is_anonymous);
    const mr = db.prepare('INSERT INTO letter_messages (letter_id, sender_type, sender_user_id, content, is_anonymous, display_name, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)')
      .run(r.lastInsertRowid, 'student', req.session.user.id, content, is_anonymous, display_name);
    insertLetterImages(mr.lastInsertRowid, req.files);
    db.exec('COMMIT');
    req.session.sentLetterId = Number(r.lastInsertRowid);
    res.redirect('/student/letters/' + r.lastInsertRowid);
  } catch (e) {
    db.exec('ROLLBACK');
    return renderErr('发送失败，请重试');
  }
});

// 信件详情（学生本人）
app.get('/student/letters/:id', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const detail = buildStudentLetter(id, req.session.user.id);
  if (!detail) return res.status(403).render('status', { user: req.session.user, title: '无法查看这封信', explanation: '仅写信人和收信人可以查看这封信。', returnHref: '/student/letters', returnLabel: '返回信件列表' });
  db.prepare("UPDATE letter_messages SET is_read = 1 WHERE letter_id = ? AND sender_type = 'admin' AND is_read = 0").run(id);
  const sent = req.session.sentLetterId === id;
  if (sent) delete req.session.sentLetterId;
  res.render('letter-detail', { user: req.session.user, title: '信件详情', ...detail, viewer: 'student', error: null, sent, backHref: '/student/letters' });
});

// 学生回复信件（支持最多 9 张图片）
app.post('/student/letters/:id/reply', requireStudent, requirePasswordChanged, (req, res, next) => {
  uploadLetterImages(req, res, err => {
    const uploadError = err && imageUploadMessage(err);
    if (err && !uploadError) return next(err);
    const id = parseInt(req.params.id, 10);
    const detail = buildStudentLetter(id, req.session.user.id);
    if (!detail || !detail.canReply) {
      cleanupUploadedFiles(req);
      if (!detail) return res.status(403).send('无法查看这封信');
      if (detail.letter.closed) return res.status(403).send('这封信已关闭，无法回复。');
      return res.status(403).send('老师回复后，你就可以继续留言。');
    }

    const renderError = (message, status = 400) => {
      const reselect = uploadError || (req.files && req.files.length);
      cleanupUploadedFiles(req);
      return res.status(status).render('letter-detail', {
        user: req.session.user, title: '信件详情', ...detail,
        viewer: 'student', error: message + (reselect ? '。请重新选择附件。' : ''),
        replyContent: req.body?.content || '', backHref: '/student/letters'
      });
    };

    if (uploadError) return renderError(uploadError);
    const content = str(req.body.content);
    if (!content) return renderError('请填写回复内容');
    if (content.length > LETTER_CONTENT_MAX) return renderError('回复内容不能超过 ' + LETTER_CONTENT_MAX + ' 字');
    if (req.files?.some(file => !storedImageType(file.path))) return renderError('无法识别附件图片');

    const display_name = detail.letter.is_anonymous ? (req.session.user.nickname || '匿名') : req.session.user.realName;
    db.exec('BEGIN');
    try {
      const mr = db.prepare('INSERT INTO letter_messages (letter_id, sender_type, sender_user_id, content, is_anonymous, display_name, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)')
        .run(id, 'student', req.session.user.id, content, detail.letter.is_anonymous, display_name);
      insertLetterImages(mr.lastInsertRowid, req.files);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return renderError('回复发送失败，请重试', 500);
    }
    return res.redirect('/student/letters/' + id);
  });
});

// 学生删除信件（软删除，仅对自己隐藏）
app.post('/student/letters/:id/delete', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('UPDATE letters SET deleted_by_student = 1 WHERE id = ? AND sender_user_id = ?').run(id, req.session.user.id);
  res.redirect('/student/letters');
});

const studentNotificationEvents = `
  WITH events AS (
    SELECT 'like' AS kind, pl.id AS event_id, p.id AS target_id, pl.created_at,
           SUBSTR(COALESCE(NULLIF(TRIM(p.title), ''), p.content), 1, 80) AS preview, 0 AS source_read
    FROM posts p JOIN post_likes pl ON pl.post_id = p.id
    WHERE p.user_id = @uid AND p.deleted_at IS NULL AND pl.user_id <> @uid
    UNION ALL
    SELECT 'reply', c.id, p.id, c.created_at, SUBSTR(c.content, 1, 80), 0
    FROM posts p JOIN comments c ON c.post_id = p.id
    WHERE p.user_id = @uid AND p.deleted_at IS NULL AND c.deleted_at IS NULL
      AND (c.is_admin_reply = 1 OR c.user_id <> @uid)
    UNION ALL
    SELECT 'letter', m.id, l.id, m.created_at, l.category, m.is_read
    FROM letters l JOIN letter_messages m ON m.letter_id = l.id
    WHERE l.sender_user_id = @uid AND l.deleted_by_student = 0 AND m.sender_type = 'admin'
  ), inbox AS (
    SELECT e.*, (e.source_read = 0 AND r.event_id IS NULL) AS unread
    FROM events e LEFT JOIN student_notification_reads r
      ON r.student_id = @uid AND r.kind = e.kind AND r.event_id = e.event_id
  )
`;

function studentNotificationCount(uid) {
  return db.prepare(studentNotificationEvents + 'SELECT COUNT(*) AS count FROM inbox WHERE unread').get({ uid }).count;
}

app.get('/student/notifications', requireStudent, requirePasswordChanged, (req, res) => {
  const uid = req.session.user.id;
  const page = Math.min(listPage(req).page, 1000000);
  const limit = LIST_PAGE_SIZE;
  const notifications = db.prepare(studentNotificationEvents + `
    SELECT * FROM inbox ORDER BY created_at DESC, kind, event_id DESC LIMIT @limit OFFSET @offset
  `).all({ uid, limit: limit + 1, offset: (page - 1) * limit });
  res.set('Cache-Control', 'private, no-store');
  res.render('student-notifications', {
    user: req.session.user, title: '消息通知', notifications: notifications.slice(0, limit),
    unread: studentNotificationCount(uid), page, hasMore: notifications.length > limit
  });
});

app.post('/student/notifications/read', requireStudent, requirePasswordChanged, (req, res) => {
  db.prepare(studentNotificationEvents + `
    INSERT OR IGNORE INTO student_notification_reads (student_id, kind, event_id)
    SELECT @uid, kind, event_id FROM inbox WHERE unread
  `).run({ uid: req.session.user.id });
  res.redirect(303, '/student/notifications');
});

// 标记单条通知已读（点击通知项进入详情时由前端 fire-and-forget 调用）
app.post('/student/notifications/read-one', requireStudent, requirePasswordChanged, (req, res) => {
  const kind = req.body.kind;
  const eventId = parseInt(req.body.event_id, 10);
  if (['like', 'reply', 'letter'].indexOf(kind) === -1 || !Number.isInteger(eventId)) {
    return res.status(400).json({ ok: false });
  }
  db.prepare('INSERT OR IGNORE INTO student_notification_reads (student_id, kind, event_id) VALUES (?, ?, ?)')
    .run(req.session.user.id, kind, eventId);
  res.json({ ok: true });
});

// 个人封面归属于当前学生，上传沿用站内图片存储。
app.post('/student/me/cover', requireStudent, requirePasswordChanged, (req, res, next) => {
  imageUpload.array('cover', 1)(req, res, error => {
    if (error) { cleanupUploadedFiles(req); return res.status(400).json({ ok: false, message: '请选择 5MB 以内的 JPG、PNG 或 WebP 图片。' }); }
    next();
  });
}, (req, res) => {
  const files = req.files || [];
  const file = files[0];
  const current = db.prepare('SELECT profile_cover FROM students WHERE id=?').get(req.session.user.id);
  const key = str(req.body.preset);
  const y = Number(req.body.position);
  let cover = key;
  if (file) {
    const bytes = fs.readFileSync(file.path);
    const valid = (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
      bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
      (bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP');
    if (!valid || !['image/jpeg','image/jpg','image/png','image/webp'].includes(file.mimetype)) {
      cleanupUploadedFiles(req);
      return res.status(400).json({ ok: false, message: '这张图片无法使用，请重新选择 JPG、PNG 或 WebP 图片。' });
    }
    cover = '/uploads/' + file.filename;
  } else if (key === 'custom' && current.profile_cover.startsWith('/uploads/')) {
    cover = current.profile_cover;
  } else if (!profileCovers.options.some(option => option.key === key)) {
    return res.status(400).json({ ok: false, message: '请选择背景图片。' });
  }
  if (!Number.isFinite(y) || y < 0 || y > 100) {
    cleanupUploadedFiles(req);
    return res.status(400).json({ ok: false, message: '请重新调整图片位置。' });
  }
  db.prepare('UPDATE students SET profile_cover=?, profile_cover_y=? WHERE id=?').run(cover, String(y), req.session.user.id);
  res.json({ ok: true, cover: profileCovers.resolve(cover, y) });
});

// 学生「我的」汇总页
app.get('/student/me', requireStudent, requirePasswordChanged, (req, res) => {
  const uid = req.session.user.id;
  const counts = {
    posts: db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND deleted_at IS NULL').get(uid).c,
    comments: db.prepare(`
      SELECT COUNT(*) AS c FROM comments c JOIN posts p ON p.id = c.post_id
      WHERE c.user_id = ? AND c.deleted_at IS NULL AND c.is_admin_reply = 0 AND p.deleted_at IS NULL
    `).get(uid).c,
    favorites: db.prepare('SELECT COUNT(*) AS c FROM post_favorites f JOIN posts p ON p.id=f.post_id WHERE f.user_id=? AND p.deleted_at IS NULL').get(uid).c,
    notifications: studentNotificationCount(uid)
  };
  const recentPosts = db.prepare(`
    SELECT p.id, p.title, p.zone, substr(p.content,1,60) AS excerpt, p.created_at,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id=p.id) AS likes,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS replies,
      (SELECT COUNT(*) FROM post_favorites f WHERE f.post_id=p.id) AS saves
    FROM posts p
    WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 3
  `).all(uid);
  const cover = db.prepare('SELECT profile_cover, profile_cover_y FROM students WHERE id=?').get(uid);
  res.render('student-me', { user: req.session.user, title: '我的', recentPosts, counts, coverOptions: profileCovers.options, profileCover: profileCovers.resolve(cover.profile_cover, cover.profile_cover_y), nicknameSaved: req.query.nickname === 'saved' });
});

app.get(['/student/me/posts', '/student/me/comments'], requireStudent, requirePasswordChanged, (req, res) => {
  const uid = req.session.user.id;
  const isPosts = /\/posts\/?$/i.test(req.path);
  const { page, limit } = listPage(req);
  if (!Number.isSafeInteger(page * limit)) return res.redirect(isPosts ? '/student/me/posts' : '/student/me/comments');
  const offset = (page - 1) * limit;
  const items = db.prepare(isPosts ? `
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.display_name, p.avatar_key, p.tags, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT file_path FROM post_images i WHERE i.post_id = p.id ORDER BY i.id LIMIT 1) AS first_image
    FROM posts p WHERE p.user_id = ? AND p.deleted_at IS NULL
    ORDER BY p.id DESC LIMIT ? OFFSET ?
  ` : `
    SELECT c.id, c.content, c.created_at, c.post_id, p.zone,
      (p.accepted_comment_id = c.id) AS is_accepted
    FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE c.user_id = ? AND c.deleted_at IS NULL AND c.is_admin_reply = 0 AND p.deleted_at IS NULL
    ORDER BY c.id DESC LIMIT ? OFFSET ?
  `).all(uid, limit + 1, offset);
  if (isPosts) attachFeedData(items, uid);
  res.render('student-my-content', {
    user: req.session.user, title: isPosts ? '我的帖子' : '我的评论', isPosts,
    items: items.slice(0, limit), page, hasMore: items.length > limit
  });
});

// ===== 管理员端首页 =====
app.get('/admin', requireAdmin, requirePasswordChanged, (req, res) => {
  res.render('admin-home', { user: req.session.user, title: '管理后台' });
});

// ===== 管理员 - 帖子管理 =====
app.get('/admin/posts', requireAdmin, requirePasswordChanged, (req, res) => {
  // 分区筛选：白名单只接受 study / life，其余值（含非法输入）按「全部」处理
  const zone = req.query.zone === 'study' || req.query.zone === 'life' ? req.query.zone : '';
  // 管理员列表绝不查询/返回 user_id，匿名帖子作者身份不可见
  const posts = db.prepare(`
    SELECT p.id, p.zone, p.title, p.post_type, p.help_status, p.content, p.is_anonymous, p.display_name, p.avatar_key, p.created_at,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM reports r JOIN comments rc ON rc.id=r.target_id
        WHERE r.target_type='comment' AND r.status='pending' AND rc.deleted_at IS NULL AND rc.post_id=p.id) AS pending_comment_reports,
      EXISTS(SELECT 1 FROM featured f WHERE f.post_id = p.id) AS is_featured
    FROM posts p
    WHERE p.deleted_at IS NULL${zone ? ' AND p.zone = ?' : ''}
    ORDER BY p.id DESC
  `).all(...(zone ? [zone] : []));
  res.render('admin-posts', { user: req.session.user, title: '帖子管理', posts, zone, error: null, message: null });
});

function adminPostsZoneQuery(req) {
  return ['study', 'life'].includes(req.query.zone) ? '?zone=' + req.query.zone : '';
}

function renderAdminPost(req, res, detail, error = null, replyContent = '') {
  const zoneQuery = adminPostsZoneQuery(req);
  return res.render('admin-post-detail', {
    user: req.session.user, title: '帖子详情', post: detail.post, comments: detail.comments,
    isFeatured: detail.isFeatured, error, message: null, replyContent, zoneQuery,
    commentFilter: req.query.comments === 'reported' ? 'reported' : 'all',
    commentReports: db.prepare(`
      SELECT r.id, r.target_id, r.reason, r.created_at FROM reports r
      JOIN comments c ON c.id=r.target_id
      WHERE r.target_type='comment' AND r.status='pending' AND c.post_id=? AND c.deleted_at IS NULL
      ORDER BY r.id DESC
    `).all(detail.post.id),
    detailHref: '/admin/posts/' + detail.post.id + zoneQuery, backHref: '/admin/posts' + zoneQuery
  });
}

// 管理员 - 帖子详情（不含 user_id）
app.get('/admin/posts/:id', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const detail = buildAdminPostDetail(id);
  if (!detail) return res.status(404).render('status', { user: req.session.user, title: '帖子不存在', explanation: '帖子可能已被删除，也可能是链接已失效。', returnHref: '/admin/posts', returnLabel: '返回帖子列表' });
  return renderAdminPost(req, res, detail);
});

// 管理员回复帖子（一级评论，显示管理员身份，不匿名）
app.post('/admin/posts/:id/reply', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const content = str(req.body.content);
  const detail = buildAdminPostDetail(id);
  if (!detail) return res.status(404).send('帖子不存在');
  if (!content || content.length > 300) {
    const error = content ? '回复内容不能超过 300 字' : '回复内容不能为空';
    return renderAdminPost(req, res, detail, error, req.body.content || '');
  }

  const admin = db.prepare('SELECT display_name, username FROM admins WHERE id = ?').get(req.session.user.id);
  const displayName = admin.display_name || admin.username;
  db.prepare('INSERT INTO comments (post_id, admin_id, content, is_anonymous, display_name, is_admin_reply) VALUES (?, ?, ?, 0, ?, 1)')
    .run(id, req.session.user.id, content, displayName);
  res.redirect('/admin/posts/' + id + adminPostsZoneQuery(req) + '#comments');
});

// 管理员删除帖子（连带删除评论、移除精选）
app.post('/admin/posts/:id/delete', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare("UPDATE posts SET deleted_at = datetime('now','localtime') WHERE id = ? AND deleted_at IS NULL").run(id);
  db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE post_id = ? AND deleted_at IS NULL").run(id);
  db.prepare('DELETE FROM featured WHERE post_id = ?').run(id);
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/posts'));
});

// 管理员收藏帖子（进入精选）
app.post('/admin/posts/:id/feature', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const post = db.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').get(id);
  if (post) db.prepare('INSERT OR IGNORE INTO featured (post_id) VALUES (?)').run(id);
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/posts'));
});

// 管理员取消收藏
app.post('/admin/posts/:id/unfeature', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('DELETE FROM featured WHERE post_id = ?').run(id);
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/posts'));
});

// 旧评论管理入口统一进入帖子管理。
app.get('/admin/comments', requireAdmin, requirePasswordChanged, (req, res) => {
  res.redirect('/admin/posts');
});

// 管理员删除评论
app.post('/admin/comments/:id/delete', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE id = ? AND deleted_at IS NULL").run(id);
  // 若删除的评论是某求助帖采纳的最佳回答，同步解除采纳并恢复待解决
  db.prepare("UPDATE posts SET accepted_comment_id = NULL, help_status = 'open' WHERE accepted_comment_id = ? AND post_type = 'help'").run(id);
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/posts'));
});

// 管理员 - 精选内容管理
// ===== 话题管理（管理员维护各分区预设话题） =====
// 校验单个话题名：去 #、1-12 字、同区不重名；通过返回名字，非法返回 null
function validTopicName(raw, zone, excludeId) {
  const name = str(raw).replace(/^#+/, '');
  if (!name || name.length > 12) return null;
  const dup = excludeId
    ? db.prepare('SELECT id FROM zone_topics WHERE zone = ? AND name = ? AND id != ?').get(zone, name, excludeId)
    : db.prepare('SELECT id FROM zone_topics WHERE zone = ? AND name = ?').get(zone, name);
  return dup ? null : name;
}

app.get('/admin/topics', requireAdmin, requirePasswordChanged, (req, res) => {
  const rows = db.prepare('SELECT id, zone, name FROM zone_topics ORDER BY zone, sort_order, id').all();
  res.render('admin-topics', {
    user: req.session.user, title: '话题管理',
    studyTopics: rows.filter(r => r.zone === 'study'),
    lifeTopics: rows.filter(r => r.zone === 'life'),
    message: str(req.query.msg) || null, error: str(req.query.err) || null
  });
});

app.post('/admin/topics/add', requireAdmin, requirePasswordChanged, (req, res) => {
  const zone = str(req.body.zone);
  if (zone !== 'study' && zone !== 'life') return res.redirect('/admin/topics');
  const name = validTopicName(req.body.name, zone);
  if (!name) return res.redirect('/admin/topics?err=' + encodeURIComponent('话题名需为 1–12 个字，且不能与该分区现有话题重复'));
  const maxSort = db.prepare('SELECT IFNULL(MAX(sort_order), 0) AS m FROM zone_topics WHERE zone = ?').get(zone).m;
  db.prepare('INSERT INTO zone_topics (zone, name, sort_order) VALUES (?, ?, ?)').run(zone, name, maxSort + 1);
  res.redirect('/admin/topics?msg=' + encodeURIComponent('已添加话题「' + name + '」'));
});

app.post('/admin/topics/rename', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.body.id, 10);
  const row = db.prepare('SELECT id, zone FROM zone_topics WHERE id = ?').get(id);
  if (!row) return res.redirect('/admin/topics');
  const name = validTopicName(req.body.name, row.zone, id);
  if (!name) return res.redirect('/admin/topics?err=' + encodeURIComponent('话题名需为 1–12 个字，且不能与该分区现有话题重复'));
  db.prepare('UPDATE zone_topics SET name = ? WHERE id = ?').run(name, id);
  res.redirect('/admin/topics?msg=' + encodeURIComponent('已改名为「' + name + '」'));
});

app.post('/admin/topics/delete', requireAdmin, requirePasswordChanged, (req, res) => {
  db.prepare('DELETE FROM zone_topics WHERE id = ?').run(parseInt(req.body.id, 10));
  res.redirect('/admin/topics?msg=' + encodeURIComponent('已删除该话题（学生已发布的帖子标签不受影响）'));
});

// ===== 公告管理（学生首页顶部展示，置顶优先，最多 3 条） =====
app.get('/admin/announcements', requireAdmin, requirePasswordChanged, (req, res) => {
  const list = db.prepare('SELECT id, title, content, pinned, created_at FROM announcements ORDER BY pinned DESC, id DESC').all();
  res.render('admin-announcements', {
    user: req.session.user, title: '公告管理', list,
    message: str(req.query.msg) || null, error: str(req.query.err) || null
  });
});

app.post('/admin/announcements/add', requireAdmin, requirePasswordChanged, (req, res) => {
  const title = str(req.body.title);
  const content = str(req.body.content);
  if (!title || title.length > 40) return res.redirect('/admin/announcements?err=' + encodeURIComponent('公告标题必填且不超过 40 字'));
  if (content.length > 200) return res.redirect('/admin/announcements?err=' + encodeURIComponent('公告内容不超过 200 字'));
  db.prepare('INSERT INTO announcements (title, content, pinned, created_by_admin_id) VALUES (?, ?, 1, ?)').run(title, content, req.session.user.id);
  res.redirect('/admin/announcements?msg=' + encodeURIComponent('公告已发布，学生首页顶部即可看到'));
});

app.post('/admin/announcements/pin', requireAdmin, requirePasswordChanged, (req, res) => {
  const row = db.prepare('SELECT id, pinned FROM announcements WHERE id = ?').get(parseInt(req.body.id, 10));
  if (row) db.prepare('UPDATE announcements SET pinned = ? WHERE id = ?').run(row.pinned ? 0 : 1, row.id);
  res.redirect('/admin/announcements');
});

app.post('/admin/announcements/delete', requireAdmin, requirePasswordChanged, (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id = ?').run(parseInt(req.body.id, 10));
  res.redirect('/admin/announcements?msg=' + encodeURIComponent('公告已删除'));
});

app.get('/admin/featured', requireAdmin, requirePasswordChanged, (req, res) => {
  const featured = db.prepare(`
    SELECT p.id, p.zone, p.content, p.is_anonymous, p.display_name, p.avatar_key, p.created_at
    FROM featured f
    JOIN posts p ON p.id = f.post_id
    WHERE p.deleted_at IS NULL
    ORDER BY f.id DESC
  `).all();
  res.render('admin-featured', { user: req.session.user, title: '精选管理', featured });
});

// ===== 管理员 - 举报管理 =====

// 举报列表（待处理优先）
app.get('/admin/reports', requireAdmin, requirePasswordChanged, (req, res) => {
  const reports = db.prepare(`
    SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at,
      CASE WHEN r.target_type='post' THEN r.target_id
        ELSE (SELECT post_id FROM comments WHERE id=r.target_id) END AS post_id,
      CASE WHEN r.target_type='post'
        THEN (SELECT content FROM posts WHERE id = r.target_id)
        ELSE (SELECT content FROM comments WHERE id = r.target_id) END AS target_content,
      CASE WHEN r.target_type='post'
        THEN (SELECT display_name FROM posts WHERE id = r.target_id)
        ELSE (SELECT display_name FROM comments WHERE id = r.target_id) END AS target_display_name
    FROM reports r
    ORDER BY (r.status = 'pending') DESC, r.id DESC
  `).all();
  res.render('admin-reports', { user: req.session.user, title: '举报处理', reports });
});

// 处理举报：标记已处理，可选删除被举报内容
app.post('/admin/reports/:id/handle', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
  if (!report) return res.redirect(safeRedirect(str(req.body.redirect), '/admin/reports'));
  db.prepare("UPDATE reports SET status='handled', handled_by_admin_id=? WHERE id=?").run(req.session.user.id, id);
  if (str(req.body.delete_target) === '1') {
    if (report.target_type === 'post') {
      db.prepare("UPDATE posts SET deleted_at = datetime('now','localtime') WHERE id = ?").run(report.target_id);
      db.prepare("UPDATE posts SET accepted_comment_id=NULL, help_status='open' WHERE accepted_comment_id=? AND post_type='help'").run(report.target_id);
      db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE post_id = ?").run(report.target_id);
      db.prepare('DELETE FROM featured WHERE post_id = ?').run(report.target_id);
    } else {
      db.prepare("UPDATE posts SET accepted_comment_id=NULL, help_status='open' WHERE accepted_comment_id=? AND post_type='help'").run(report.target_id);
      db.prepare("UPDATE comments SET deleted_at = datetime('now','localtime') WHERE id = ?").run(report.target_id);
    }
  }
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/reports'));
});

// 驳回举报（内容保留）
app.post('/admin/reports/:id/dismiss', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare("UPDATE reports SET status='dismissed', handled_by_admin_id=? WHERE id=?").run(req.session.user.id, id);
  res.redirect(safeRedirect(str(req.body.redirect), '/admin/reports'));
});

// ===== 管理员 - 私密信件管理 =====

// 发给我自己的信件列表
app.get('/admin/letters', requireAdmin, requirePasswordChanged, (req, res) => {
  const letters = db.prepare(`
    SELECT l.id, l.category, l.closed, l.created_at,
      (SELECT display_name FROM letter_messages m WHERE m.letter_id = l.id AND m.sender_type = 'student' ORDER BY m.id ASC LIMIT 1) AS sender_display_name,
      (SELECT COUNT(*) FROM letter_messages m WHERE m.letter_id = l.id AND m.sender_type = 'student' AND m.is_read = 0) AS unread_count,
      (SELECT content FROM letter_messages m WHERE m.letter_id = l.id ORDER BY m.id DESC LIMIT 1) AS last_content,
      (SELECT created_at FROM letter_messages m WHERE m.letter_id = l.id ORDER BY m.id DESC LIMIT 1) AS last_time
    FROM letters l
    WHERE l.receiver_admin_id = ? AND l.deleted_by_admin = 0
    ORDER BY l.id DESC
  `).all(req.session.user.id);
  res.render('admin-letters', { user: req.session.user, title: '收到的信件', letters });
});

// 信件详情（仅指定接收管理员本人）
app.get('/admin/letters/:id', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const detail = buildAdminLetter(id, req.session.user.id);
  if (!detail) return res.status(403).render('status', { user: req.session.user, title: '无法查看这封信', explanation: '仅写信人和收信人可以查看这封信。', returnHref: '/admin/letters', returnLabel: '返回信件列表' });
  db.prepare("UPDATE letter_messages SET is_read = 1 WHERE letter_id = ? AND sender_type = 'student' AND is_read = 0").run(id);
  res.render('admin-letter-detail', { user: req.session.user, title: '信件详情', letter: detail.letter, messages: detail.messages, error: null, replied: req.query.replied === '1', backHref: '/admin/letters' });
});

// 管理员回复信件
app.post('/admin/letters/:id/reply', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const detail = buildAdminLetter(id, req.session.user.id);
  if (!detail) return res.status(403).send('无法查看这封信');
  if (detail.letter.closed) return res.status(403).send('这封信已关闭，无法回复。');

  const content = str(req.body.content);
  if (!content) {
    return res.render('admin-letter-detail', { user: req.session.user, title: '信件详情', letter: detail.letter, messages: detail.messages, error: '回复内容不能为空', replyContent: req.body.content || '', backHref: '/admin/letters' });
  }
  if (content.length > LETTER_CONTENT_MAX) {
    return res.render('admin-letter-detail', { user: req.session.user, title: '信件详情', letter: detail.letter, messages: detail.messages, error: '回复内容不能超过 ' + LETTER_CONTENT_MAX + ' 字', replyContent: req.body.content || '', backHref: '/admin/letters' });
  }

  const admin = db.prepare('SELECT display_name, username FROM admins WHERE id = ?').get(req.session.user.id);
  const displayName = admin.display_name || admin.username;
  db.prepare('INSERT INTO letter_messages (letter_id, sender_type, sender_admin_id, content, is_anonymous, display_name, is_read) VALUES (?, ?, ?, ?, 0, ?, 0)')
    .run(id, 'admin', req.session.user.id, content, displayName);
  res.redirect('/admin/letters/' + id + '?replied=1#adminLetterReply');
});

// 管理员删除信件（软删除，仅对自己隐藏）
app.post('/admin/letters/:id/delete', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('UPDATE letters SET deleted_by_admin = 1 WHERE id = ? AND receiver_admin_id = ?').run(id, req.session.user.id);
  res.redirect('/admin/letters');
});

// 管理员关闭信件（关闭后双方不能再回复）
app.post('/admin/letters/:id/close', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('UPDATE letters SET closed = 1 WHERE id = ? AND receiver_admin_id = ?').run(id, req.session.user.id);
  res.redirect('/admin/letters/' + id);
});

// ===== 顶级管理员 - 学生账户管理 =====
app.get('/admin/students', requireSuper, requirePasswordChanged, (req, res) => {
  renderAdminStudents(res, req, req.query.message || null, req.query.error || null);
});

// 批量导入学生（xlsx / csv）
app.post('/admin/students/import', requireSuper, requirePasswordChanged, upload.single('file'), (req, res) => {
  if (!req.file) {
    return renderAdminStudents(res, req, null, '请选择要上传的文件');
  }

  // 文件格式校验：只接受 xlsx / xls / csv（按扩展名）
  const ext = (path.extname(req.file.originalname || '') || '').toLowerCase();
  if (ext !== '.xlsx' && ext !== '.xls' && ext !== '.csv') {
    return renderAdminStudents(res, req, null, '文件格式不正确，请上传 xlsx 或 csv 文件');
  }

  let rows;
  try {
    const buf = req.file.buffer;
    // xlsx 是 zip 格式（以 PK 开头），csv 是纯文本；csv 用 decodeText 自动识别 UTF-8 / GBK
    const isXlsx = buf.length > 2 && buf[0] === 0x50 && buf[1] === 0x4B;
    const wb = isXlsx
      ? XLSX.read(buf, { type: 'buffer' })
      : XLSX.read(decodeText(buf), { type: 'string' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    // raw:false 让单元格以字符串返回，避免学号被转成数字（丢失前导零）
    rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false });
  } catch (e) {
    return renderAdminStudents(res, req, null, '文件解析失败，请上传有效的 xlsx 或 csv 文件');
  }

  const hash = bcrypt.hashSync(STUDENT_INITIAL_PASSWORD, 10);
  const existing = new Set(db.prepare('SELECT student_no FROM students').all().map(r => r.student_no));
  const seenInFile = new Set();

  let success = 0;
  const errors = [];

  // 跳过表头行（第一行含「学号」字样时）
  let start = 0;
  if (rows.length > 0 && Array.isArray(rows[0]) && /学号|姓名|student|name/i.test(String(rows[0][0] || ''))) {
    start = 1;
  }

  // 用事务包住循环，中途出错可整体回滚，避免留下半套数据
  db.exec('BEGIN');
  try {
    for (let i = start; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row)) continue;
      const student_no = String(row[0] == null ? '' : row[0]).trim();
      const real_name = String(row[1] == null ? '' : row[1]).trim();
      const lineNo = i + 1;

      if (!student_no || !real_name) { errors.push(`第 ${lineNo} 行：学号或姓名为空`); continue; }
      // 学号只可能是数字/字母，出现中文或乱码说明文件编码有问题，跳过该行
      if (!/^[A-Za-z0-9]+$/.test(student_no)) { errors.push(`第 ${lineNo} 行：学号「${student_no}」含非法字符`); continue; }
      if (seenInFile.has(student_no)) { errors.push(`第 ${lineNo} 行：学号 ${student_no} 在文件内重复`); continue; }
      if (existing.has(student_no)) { errors.push(`第 ${lineNo} 行：学号 ${student_no} 已存在`); continue; }

      seenInFile.add(student_no);
      existing.add(student_no);
      db.prepare('INSERT INTO students (student_no, real_name, password_hash, nickname, must_change_password) VALUES (?, ?, ?, NULL, 1)')
        .run(student_no, real_name, hash);
      success++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return renderAdminStudents(res, req, null, '导入失败，已整体回滚：' + e.message);
  }

  const message = `导入完成：成功 ${success} 条，失败 ${errors.length} 条`;
  renderAdminStudents(res, req, message, errors.length ? errors.join('；') : null);
});

// 重置学生密码（恢复为统一初始密码，并强制下次登录改密）
app.post('/admin/students/:id/reset-password', requireSuper, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/students');
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (student) {
    const hash = bcrypt.hashSync(STUDENT_INITIAL_PASSWORD, 10);
    db.prepare('UPDATE students SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(hash, id);
  }
  res.redirect('/admin/students');
});

// 删除学生（仅限没有任何内容记录的学生，彻底删除；有记录则拒绝，避免外键错误与连带删除内容）
app.post('/admin/students/:id/delete', requireSuper, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/students');
  const student = db.prepare('SELECT id, student_no, real_name FROM students WHERE id = ?').get(id);
  if (!student) return res.redirect('/admin/students');

  // 复查 5 处内容计数与删除放在同一事务里，防止「检查完还没删，学生这期间发了帖」的竞态
  db.exec('BEGIN');
  try {
    const counts = [
      db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get(id).c,
      db.prepare('SELECT COUNT(*) AS c FROM comments WHERE user_id = ?').get(id).c,
      db.prepare('SELECT COUNT(*) AS c FROM letters WHERE sender_user_id = ?').get(id).c,
      db.prepare('SELECT COUNT(*) AS c FROM letter_messages WHERE sender_user_id = ?').get(id).c,
      db.prepare('SELECT COUNT(*) AS c FROM vote_records WHERE user_id = ?').get(id).c
    ];
    if (counts.some(c => c > 0)) {
      db.exec('ROLLBACK');
      return res.redirect('/admin/students?error=' + encodeURIComponent('该学生已有发帖 / 评论 / 信件 / 投票记录，不能删除。'));
    }
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    db.exec('COMMIT');
    console.log('[删除学生] id=' + id + ' no=' + student.student_no);
    return res.redirect('/admin/students?message=' + encodeURIComponent('已删除学生 ' + student.student_no + '（' + student.real_name + '）'));
  } catch (e) {
    db.exec('ROLLBACK');
    return res.redirect('/admin/students?error=' + encodeURIComponent('删除失败，请重试。'));
  }
});

// ===== 顶级管理员 - 管理员账户管理 =====
app.get('/admin/admins', requireSuper, requirePasswordChanged, (req, res) => {
  renderAdminAdmins(res, req, null, null);
});

// 增加普通管理员
app.post('/admin/admins/create', requireSuper, requirePasswordChanged, (req, res) => {
  const username = str(req.body.username);
  const display_name = str(req.body.display_name);
  const initial_password = str(req.body.initial_password) || ADMIN_INITIAL_PASSWORD;

  if (!username || !display_name) {
    return renderAdminAdmins(res, req, null, '请填写账号和显示名');
  }
  if (initial_password.length < 6) {
    return renderAdminAdmins(res, req, null, '初始密码至少 6 位');
  }
  const exists = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
  if (exists) {
    return renderAdminAdmins(res, req, null, '该账号已存在');
  }

  const hash = bcrypt.hashSync(initial_password, 10);
  db.prepare('INSERT INTO admins (username, display_name, password_hash, role, must_change_password, is_active) VALUES (?, ?, ?, ?, 1, 1)')
    .run(username, display_name, hash, 'normal');

  renderAdminAdmins(res, req, `已创建管理员：${username}`, null);
});

// 重置普通管理员密码（恢复统一初始密码，并强制下次登录改密）
app.post('/admin/admins/:id/reset-password', requireSuper, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/admins');
  const admin = db.prepare('SELECT id, username, role FROM admins WHERE id = ?').get(id);
  if (admin && admin.role !== 'super') {
    const hash = bcrypt.hashSync(ADMIN_INITIAL_PASSWORD, 10);
    db.prepare('UPDATE admins SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(hash, id);
    return res.redirect('/admin/admins?message=' + encodeURIComponent('已重置管理员 ' + admin.username + ' 的密码'));
  }
  res.redirect('/admin/admins');
});

// 停用 / 启用普通管理员（顶级管理员本身不可停用）
app.post('/admin/admins/:id/toggle', requireSuper, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/admins');
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
  if (admin && admin.role !== 'super') {
    const newActive = admin.is_active === 1 ? 0 : 1;
    db.prepare('UPDATE admins SET is_active = ? WHERE id = ?').run(newActive, id);
  }
  res.redirect('/admin/admins');
});

// ===== 投票 - 管理员端 =====

// 投票列表（显式字段，不查创建者账号）
app.get('/admin/votes', requireAdmin, requirePasswordChanged, (req, res) => {
  const votes = db.prepare('SELECT id, title, description, start_time, end_time, created_at FROM votes ORDER BY id DESC').all()
    .map(v => ({
      id: v.id,
      title: v.title,
      description: v.description,
      start_time: v.start_time,
      end_time: v.end_time,
      created_at: v.created_at,
      status: voteStatus(v),
      vote_count: db.prepare('SELECT COUNT(*) AS c FROM vote_records WHERE vote_id = ?').get(v.id).c
    }));
  res.render('admin-votes', { user: req.session.user, title: '投票管理', votes });
});

// 创建投票表单
app.get('/admin/votes/new', requireAdmin, requirePasswordChanged, (req, res) => {
  res.render('vote-new', { user: req.session.user, title: '创建投票', values: {}, error: null, backHref: '/admin/votes' });
});

// 创建投票（校验标题、时间）
app.post('/admin/votes', requireAdmin, requirePasswordChanged, (req, res) => {
  const title = str(req.body.title);
  const description = str(req.body.description);
  const start_time = normalizeTime(req.body.start_time);
  const end_time = normalizeTime(req.body.end_time);
  const values = { title, description, start: str(req.body.start_time), end: str(req.body.end_time) };

  if (!title) {
    return res.render('vote-new', { user: req.session.user, title: '创建投票', values, error: '请填写投票标题', backHref: '/admin/votes' });
  }
  if (title.length > 100) {
    return res.render('vote-new', { user: req.session.user, title: '创建投票', values, error: '投票标题不能超过 100 字', backHref: '/admin/votes' });
  }
  if (!start_time || !end_time) {
    return res.render('vote-new', { user: req.session.user, title: '创建投票', values, error: '请填写开始和结束时间', backHref: '/admin/votes' });
  }
  if (start_time >= end_time) {
    return res.render('vote-new', { user: req.session.user, title: '创建投票', values, error: '开始时间必须早于结束时间', backHref: '/admin/votes' });
  }

  db.prepare('INSERT INTO votes (title, description, start_time, end_time, created_by_admin_id) VALUES (?, ?, ?, ?, ?)')
    .run(title, description, start_time, end_time, req.session.user.id);
  res.redirect('/admin/votes');
});

// 投票统计（只输出聚合结果，绝不查询个人选择）
app.get('/admin/votes/:id', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/votes');
  const vote = db.prepare('SELECT id, title, description, start_time, end_time, created_at FROM votes WHERE id = ?').get(id);
  if (!vote) return res.redirect('/admin/votes');

  const counts = { '支持': 0, '反对': 0, '中立': 0 };
  db.prepare('SELECT choice, COUNT(*) AS c FROM vote_records WHERE vote_id = ? GROUP BY choice').all(id)
    .forEach(r => { counts[r.choice] = r.c; });
  const total = counts['支持'] + counts['反对'] + counts['中立'];

  res.render('admin-vote-detail', { user: req.session.user, title: '投票统计', vote, status: voteStatus(vote), counts, total, backHref: '/admin/votes' });
});

// 修改投票起止时间表单
app.get('/admin/votes/:id/edit', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/votes');
  const vote = db.prepare('SELECT id, title, start_time, end_time FROM votes WHERE id = ?').get(id);
  if (!vote) return res.redirect('/admin/votes');
  res.render('vote-edit', {
    user: req.session.user, title: '修改投票时间', vote, error: null, backHref: '/admin/votes/' + id,
    start_value: toLocal(vote.start_time), end_value: toLocal(vote.end_time)
  });
});

// 修改投票起止时间（校验开始早于结束）
app.post('/admin/votes/:id/edit', requireAdmin, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/admin/votes');
  const vote = db.prepare('SELECT id, title, start_time, end_time FROM votes WHERE id = ?').get(id);
  if (!vote) return res.redirect('/admin/votes');

  const start_time = normalizeTime(req.body.start_time);
  const end_time = normalizeTime(req.body.end_time);

  if (!start_time || !end_time) {
    return res.render('vote-edit', {
      user: req.session.user, title: '修改投票时间', vote, error: '请填写开始和结束时间', backHref: '/admin/votes/' + id,
      start_value: toLocal(vote.start_time), end_value: toLocal(vote.end_time)
    });
  }
  if (start_time >= end_time) {
    return res.render('vote-edit', {
      user: req.session.user, title: '修改投票时间', vote, error: '开始时间必须早于结束时间', backHref: '/admin/votes/' + id,
      start_value: toLocal(vote.start_time), end_value: toLocal(vote.end_time)
    });
  }

  db.prepare('UPDATE votes SET start_time = ?, end_time = ? WHERE id = ?').run(start_time, end_time, id);
  res.redirect('/admin/votes/' + id);
});

// ===== 投票 - 学生端 =====

// 投票列表（状态 + 是否已投）
app.get('/student/votes', requireStudent, requirePasswordChanged, (req, res) => {
  const votes = db.prepare('SELECT id, title, description, start_time, end_time, created_at FROM votes ORDER BY id DESC').all()
    .map(v => ({
      id: v.id,
      title: v.title,
      description: v.description,
      start_time: v.start_time,
      end_time: v.end_time,
      created_at: v.created_at,
      status: voteStatus(v),
      voted: !!db.prepare('SELECT id FROM vote_records WHERE vote_id = ? AND user_id = ?').get(v.id, req.session.user.id)
    }));
  res.render('student-votes', { user: req.session.user, title: '投票', votes });
});

// 投票详情（未开始 / 进行中未投 / 已投 / 已结束分别展示）
app.get('/student/votes/:id', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/student/votes');
  const vote = db.prepare('SELECT id, title, description, start_time, end_time, created_at FROM votes WHERE id = ?').get(id);
  if (!vote) return res.redirect('/student/votes');

  const status = voteStatus(vote);
  const voted = !!db.prepare('SELECT id FROM vote_records WHERE vote_id = ? AND user_id = ?').get(id, req.session.user.id);

  let counts = { '支持': 0, '反对': 0, '中立': 0 };
  let total = 0;
  if (status === 'ended') {
    db.prepare('SELECT choice, COUNT(*) AS c FROM vote_records WHERE vote_id = ? GROUP BY choice').all(id)
      .forEach(r => { counts[r.choice] = r.c; });
    total = counts['支持'] + counts['反对'] + counts['中立'];
  }

  res.render('student-vote-detail', { user: req.session.user, title: '投票详情', vote, status, voted, counts, total, backHref: '/student/votes' });
});

// 提交投票（仅进行中、未投过、选项合法才写入）
app.post('/student/votes/:id', requireStudent, requirePasswordChanged, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.redirect('/student/votes');
  const vote = db.prepare('SELECT id, title, start_time, end_time FROM votes WHERE id = ?').get(id);
  if (!vote) return res.redirect('/student/votes');

  if (voteStatus(vote) !== 'active') return res.redirect('/student/votes/' + id);
  const choice = str(req.body.choice);
  if (!VOTE_CHOICES.includes(choice)) return res.redirect('/student/votes/' + id);
  const voted = !!db.prepare('SELECT id FROM vote_records WHERE vote_id = ? AND user_id = ?').get(id, req.session.user.id);
  if (voted) return res.redirect('/student/votes/' + id);

  try {
    db.prepare('INSERT INTO vote_records (vote_id, user_id, choice) VALUES (?, ?, ?)').run(id, req.session.user.id, choice);
  } catch (e) {
    // 唯一约束兜底：并发下重复提交会触发 UNIQUE(vote_id,user_id)，静默忽略
  }
  res.redirect('/student/votes/' + id);
});

// ===== 退出登录 =====
app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

// 404
app.use((req, res) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return res.status(404).send('页面不存在');
  const user = req.session.user;
  const returnHref = user ? (user.type === 'admin' ? '/admin' : '/student') : '/login';
  res.status(404).render('status', { user, title: '页面不存在', explanation: '请检查链接，或返回起始页面。', returnHref, returnLabel: user ? '返回首页' : '前往登录' });
});

function imageUploadMessage(err) {
  if (err.code === 'LIMIT_FILE_SIZE') return '文件过大，请上传 5MB 以内的文件';
  if (err.code === 'INVALID_FILE_TYPE') return err.message || '不支持的文件类型';
  if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return '图片数量过多，最多上传 9 张';
  return null;
}

// 统一错误处理，避免暴露堆栈信息
app.use((err, req, res, next) => {
  const message = imageUploadMessage(err);
  if (message) return res.status(400).send(message);
  console.error('[服务器错误]', err);
  res.status(500).send('服务器开小差了，请稍后重试');
});

async function start() {
  if (cloudStorage) await cloudStorage.initialize();
  else db.prepare('SELECT 1').get();

  const server = app.listen(PORT, HOST, () => {
    console.log(`校园匿名交流与意见反馈平台已启动，监听 ${HOST}:${PORT}`);
  });
  server.requestTimeout = 60000;
  server.on('error', error => {
    console.error('[启动失败]', error.message);
    process.exit(1);
  });
}

start().catch(error => {
  console.error('[启动失败]', error.message);
  process.exit(1);
});
