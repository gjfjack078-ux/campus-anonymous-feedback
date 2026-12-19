-- 校园匿名交流与意见反馈平台 - 数据库结构

-- 学生账户
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_no TEXT NOT NULL UNIQUE,          -- 学号（唯一）
  real_name TEXT NOT NULL,                  -- 真实姓名
  password_hash TEXT NOT NULL,              -- 密码哈希
  nickname TEXT,                            -- 网名（6 字以内）
  personal_avatar TEXT NOT NULL DEFAULT 'initial',
  anonymous_avatar TEXT NOT NULL DEFAULT 'planet',
  must_change_password INTEGER NOT NULL DEFAULT 1,  -- 1=需首次改密
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- 管理员账户
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,            -- 管理员登录账号
  display_name TEXT,                        -- 显示名（学生写信时看到，如「学工办·王老师」）
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'normal',      -- super=顶级管理员 / normal=普通管理员
  must_change_password INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,     -- 1=启用 0=停用
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- 帖子
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,                 -- 作者（内部关联，仅学生本人可见）
  zone TEXT NOT NULL,                       -- study=学习交流区 / life=生活交流区
  title TEXT NOT NULL DEFAULT '',           -- 标题（4-40 字，旧帖可能为空，为空时前端回退正文摘要）
  avatar_key TEXT NOT NULL DEFAULT 'initial',
  post_type TEXT NOT NULL DEFAULT 'discussion',  -- 内容类型：discussion讨论 / help求助 / share分享 / lost失物招领 / secondhand二手
  help_status TEXT NOT NULL DEFAULT 'open', -- 仅 help 类型有效：open待解决 / solved已解决
  accepted_comment_id INTEGER DEFAULT NULL, -- 求助帖采纳的最佳回答（评论 id；不建外键，由代码校验）
  content TEXT NOT NULL,                    -- 正文（<=800 字）
  is_anonymous INTEGER NOT NULL DEFAULT 1,  -- 1=匿名 0=实名
  display_name TEXT NOT NULL,               -- 展示名（匿名=网名快照，实名=真实姓名）
  tags TEXT NOT NULL DEFAULT '',            -- 话题标签（空格分隔的标签名，最多 5 个，每个不超过 12 字）
  deleted_at TEXT,                          -- 软删除时间（NULL=未删除）
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (user_id) REFERENCES students(id)
);

-- 评论（一级评论，含管理员回复）
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER,                          -- 学生评论作者
  admin_id INTEGER,                         -- 管理员回复者
  content TEXT NOT NULL,                    -- 评论内容（<=300 字）
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  display_name TEXT NOT NULL,
  is_admin_reply INTEGER NOT NULL DEFAULT 0,
  avatar_key TEXT NOT NULL DEFAULT 'initial',
  deleted_at TEXT,                          -- 软删除时间（NULL=未删除）
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (post_id) REFERENCES posts(id),
  FOREIGN KEY (user_id) REFERENCES students(id),
  FOREIGN KEY (admin_id) REFERENCES admins(id)
);

-- 精选（收藏）
CREATE TABLE IF NOT EXISTS featured (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (post_id) REFERENCES posts(id)
);

-- 私密信件（对话线程）
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_user_id INTEGER NOT NULL,          -- 写信学生
  receiver_admin_id INTEGER NOT NULL,       -- 接收管理员
  category TEXT NOT NULL,                   -- 心理 / 生活权益 / 学习方面 / 其他
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  closed INTEGER NOT NULL DEFAULT 0,        -- 1=已关闭
  deleted_by_student INTEGER NOT NULL DEFAULT 0,  -- 学生软删除
  deleted_by_admin INTEGER NOT NULL DEFAULT 0,    -- 管理员软删除
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (sender_user_id) REFERENCES students(id),
  FOREIGN KEY (receiver_admin_id) REFERENCES admins(id)
);

-- 私密信件消息
CREATE TABLE IF NOT EXISTS letter_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  letter_id INTEGER NOT NULL,
  sender_type TEXT NOT NULL,                -- student / admin
  sender_user_id INTEGER,                   -- 学生发送时
  sender_admin_id INTEGER,                  -- 管理员发送时
  content TEXT NOT NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  display_name TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,       -- 接收方是否已读
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (letter_id) REFERENCES letters(id)
);

-- 投票
-- 时间统一使用格式 YYYY-MM-DD HH:MM:SS，判断投票状态时用字符串比较，务必保持此格式一致
CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,                         -- 说明（可选）
  start_time TEXT NOT NULL,                 -- 开始时间，格式 YYYY-MM-DD HH:MM:SS
  end_time TEXT NOT NULL,                   -- 结束时间，格式 YYYY-MM-DD HH:MM:SS
  created_by_admin_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (created_by_admin_id) REFERENCES admins(id)
);

-- 投票记录（一人一票）
CREATE TABLE IF NOT EXISTS vote_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vote_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  choice TEXT NOT NULL,                     -- 支持 / 反对 / 中立
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(vote_id, user_id),
  FOREIGN KEY (vote_id) REFERENCES votes(id),
  FOREIGN KEY (user_id) REFERENCES students(id)
);

-- 帖子点赞（一人一赞，重复点赞则取消）
CREATE TABLE IF NOT EXISTS post_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(id),
  FOREIGN KEY (user_id) REFERENCES students(id)
);

-- 帖子收藏（学生个人收藏，区别于管理员精选 featured）
CREATE TABLE IF NOT EXISTS post_favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(id),
  FOREIGN KEY (user_id) REFERENCES students(id)
);

-- 帖子图片（一个帖子可有多张）
CREATE TABLE IF NOT EXISTS post_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,                  -- 相对 public 的路径，如 /uploads/xxx.jpg
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (post_id) REFERENCES posts(id)
);

-- 分区预设话题（管理员在后台维护；新库首次启动写入默认话题）
CREATE TABLE IF NOT EXISTS zone_topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  zone TEXT NOT NULL,                       -- study=学习交流区 / life=生活交流区
  name TEXT NOT NULL,                       -- 话题名（1-12 字，同区内唯一）
  sort_order INTEGER NOT NULL DEFAULT 0,    -- 展示顺序（管理员设置的话题优先展示）
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(zone, name)
);

-- 站内公告（管理员发布，学生首页顶部展示，置顶优先，最多展示 3 条）
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,                      -- 标题（1-40 字）
  content TEXT NOT NULL DEFAULT '',         -- 内容（可选，0-200 字）
  pinned INTEGER NOT NULL DEFAULT 1,        -- 1=置顶优先展示 / 0=普通
  created_by_admin_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (created_by_admin_id) REFERENCES admins(id)
);

-- 话题关注（学生关注话题，首页「与我有关」按关注后新帖数汇总；一人最多 50 个）
CREATE TABLE IF NOT EXISTS topic_follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  topic TEXT NOT NULL,                      -- 话题名（1-12 字，关注时已规范化）
  last_seen_post_id INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(user_id, topic),
  FOREIGN KEY (user_id) REFERENCES students(id)
);
CREATE INDEX IF NOT EXISTS idx_topic_follows_topic ON topic_follows(topic);

-- 评论图片（一个评论可有多张）
CREATE TABLE IF NOT EXISTS comment_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (comment_id) REFERENCES comments(id)
);

-- 私密信件消息图片（一条消息可有多张）
CREATE TABLE IF NOT EXISTS letter_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (message_id) REFERENCES letter_messages(id)
);

-- 举报（学生举报帖子或评论，管理员处理）
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL,                -- post / comment
  target_id INTEGER NOT NULL,
  reporter_user_id INTEGER NOT NULL,
  reason TEXT NOT NULL,                     -- 举报原因
  status TEXT NOT NULL DEFAULT 'pending',   -- pending=待处理 / handled=已处理 / dismissed=已驳回
  handled_by_admin_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (reporter_user_id) REFERENCES students(id)
);

-- 会话持久化（express-session 自定义 Store 存储，服务重启不丢登录态）
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,                     -- 会话 id
  sess TEXT NOT NULL,                       -- JSON 序列化的会话内容
  expired_at INTEGER NOT NULL               -- 过期时间（毫秒时间戳）
);
CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions(expired_at);

-- ============================================================
-- 高频查询索引（IF NOT EXISTS 幂等）
-- 注意：post_likes/post_favorites 的 UNIQUE(post_id, user_id)、
-- featured 的 UNIQUE(post_id)、vote_records 的 UNIQUE(vote_id, user_id)
-- 已覆盖对应首列查询，不再重复建索引。
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_posts_zone_id ON posts(zone, deleted_at, id);
CREATE INDEX IF NOT EXISTS idx_posts_user_created ON posts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at);
CREATE INDEX IF NOT EXISTS idx_posts_type_status ON posts(post_type, help_status);
CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id, deleted_at, id);
CREATE INDEX IF NOT EXISTS idx_comments_user_created ON comments(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_post_favorites_user ON post_favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_post_images_post ON post_images(post_id);
CREATE INDEX IF NOT EXISTS idx_comment_images_comment ON comment_images(comment_id);
CREATE INDEX IF NOT EXISTS idx_letters_sender ON letters(sender_user_id, deleted_by_student);
CREATE INDEX IF NOT EXISTS idx_letters_receiver ON letters(receiver_admin_id, deleted_by_admin);
CREATE INDEX IF NOT EXISTS idx_letter_messages_letter_id ON letter_messages(letter_id, id);
CREATE INDEX IF NOT EXISTS idx_letter_messages_read ON letter_messages(letter_id, is_read);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, id);
CREATE INDEX IF NOT EXISTS idx_announcements_pinned ON announcements(pinned, id);

-- 帖子表情回应（一人对每个表情只能回应一次，再次点击则取消）
CREATE TABLE IF NOT EXISTS student_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES students(id),
  sidebar TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS post_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES students(id),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  zone TEXT NOT NULL DEFAULT 'study',
  tags TEXT NOT NULL DEFAULT '',
  post_type TEXT NOT NULL DEFAULT 'discussion',
  help_solved TEXT NOT NULL DEFAULT '',
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  images TEXT NOT NULL DEFAULT '[]',
  client_key TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  published_post_id INTEGER REFERENCES posts(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_drafts_owner ON post_drafts(user_id, published_post_id, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_drafts_client ON post_drafts(user_id, client_key) WHERE client_key != '';

CREATE TABLE IF NOT EXISTS student_notification_reads (
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('like', 'reply', 'letter')),
  event_id INTEGER NOT NULL,
  PRIMARY KEY (student_id, kind, event_id)
);

CREATE TABLE IF NOT EXISTS post_reactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  emoji TEXT NOT NULL,                      -- 😂 ❤️ 👍 😮 😢 🔥
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE(post_id, student_id, emoji),
  FOREIGN KEY (post_id) REFERENCES posts(id),
  FOREIGN KEY (student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS student_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES students(id),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  images TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_student_notes_owner ON student_notes(user_id, updated_at);

CREATE TABLE IF NOT EXISTS post_files (
  id TEXT PRIMARY KEY,
  owner INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  draft_id INTEGER REFERENCES post_drafts(id) ON DELETE CASCADE,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  note_id INTEGER REFERENCES student_notes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  body BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_files_post ON post_files(post_id);
CREATE INDEX IF NOT EXISTS idx_files_draft ON post_files(draft_id);
CREATE INDEX IF NOT EXISTS idx_files_note ON post_files(note_id);
CREATE TRIGGER IF NOT EXISTS remove_post_files AFTER UPDATE OF deleted_at ON posts
WHEN NEW.deleted_at IS NOT NULL BEGIN
  DELETE FROM post_files WHERE post_id=NEW.id;
END;
