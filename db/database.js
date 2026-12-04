// 数据库连接与初始化
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, 'data.db');

// 打开（不存在则自动创建）数据库文件
const db = new DatabaseSync(DB_PATH);

// 开启外键约束
db.exec('PRAGMA foreign_keys = ON;');

// 执行建表语句（IF NOT EXISTS，可重复执行）
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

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
  const hash = bcrypt.hashSync('admin123', 10);
  db.prepare(
    "INSERT INTO admins (username, display_name, password_hash, role, must_change_password, is_active) VALUES (?, ?, ?, 'super', 1, 1)"
  ).run('admin', '超级管理员', hash);
  console.log('[初始化] 已创建默认顶级管理员：账号 admin / 密码 admin123（首次登录需修改密码）');
}
initDefaultSuperAdmin();

module.exports = db;
