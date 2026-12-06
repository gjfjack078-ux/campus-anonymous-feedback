// express-session 自定义 SQLite Store：会话持久化到本地库，服务重启不丢登录态。
// 不引入新依赖，基于 express-session 自带的 Store 基类实现。
const { Store } = require('express-session');
const db = require('./database');

// 单天毫秒数（会话内容里没有数字 maxAge 时的兜底）
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

class SqliteSessionStore extends Store {
  constructor({ cloud = false } = {}) {
    super();
    this.cloud = cloud;
    if (cloud) return;
    // 启动时清一次过期会话；之后每 60 分钟清理一次（unref 不阻止进程自然退出）
    this.clearExpired();
    this._timer = setInterval(() => this.clearExpired(), 60 * 60 * 1000);
    if (typeof this._timer.unref === 'function') this._timer.unref();
  }

  // 删除已过期会话
  clearExpired() {
    try {
      db.prepare('DELETE FROM sessions WHERE expired_at < ?').run(Date.now());
    } catch (err) {
      console.error('[session-store] 清理过期会话失败:', err.message);
    }
  }

  // 读取会话：不存在或已过期回调 null（过期时顺手删除）
  get(sid, callback) {
    try {
      const row = db.prepare('SELECT sess, expired_at FROM sessions WHERE sid = ?').get(sid);
      if (!row) return callback();
      if (row.expired_at <= Date.now()) {
        db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        return callback();
      }
      callback(null, JSON.parse(row.sess));
    } catch (err) {
      callback(err);
    }
  }

  // 写入/更新会话：sid 冲突时更新内容与过期时间
  set(sid, sess, callback) {
    try {
      if (this.cloud) this.clearExpired();
      const maxAge = typeof sess.cookie.maxAge === 'number' ? sess.cookie.maxAge : ONE_DAY_MS;
      db.prepare(`
        INSERT INTO sessions (sid, sess, expired_at) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expired_at = excluded.expired_at
      `).run(sid, JSON.stringify(sess), Date.now() + maxAge);
      if (callback) callback();
    } catch (err) {
      if (callback) callback(err);
    }
  }

  // 删除会话（登出）
  destroy(sid, callback) {
    try {
      db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      if (callback) callback();
    } catch (err) {
      if (callback) callback(err);
    }
  }

  // 刷新过期时间（resave:false 时 express-session 用 touch 延长会话）
  touch(sid, sess, callback) {
    try {
      const maxAge = typeof sess.cookie.maxAge === 'number' ? sess.cookie.maxAge : ONE_DAY_MS;
      const expires = Date.now() + maxAge;
      if (this.cloud) {
        db.prepare('UPDATE sessions SET expired_at = ? WHERE sid = ? AND expired_at < ?').run(expires, sid, expires - 5 * 60 * 1000);
      } else {
        db.prepare('UPDATE sessions SET expired_at = ? WHERE sid = ?').run(expires, sid);
      }
      if (callback) callback();
    } catch (err) {
      if (callback) callback(err);
    }
  }
}

module.exports = SqliteSessionStore;
