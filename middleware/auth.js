// 鉴权中间件
const db = require('../db/database');

// 学生专用
function requireStudent(req, res, next) {
  if (req.session && req.session.user && req.session.user.type === 'student') {
    // 学生可能已被超管删除，session 里的 id 会指向不存在的行，补一次主键查询兜底
    const profile = db.prepare('SELECT id, personal_avatar, anonymous_avatar FROM students WHERE id = ?').get(req.session.user.id);
    if (profile) {
      req.session.user.personalAvatar = profile.personal_avatar;
      req.session.user.anonymousAvatar = profile.anonymous_avatar;
      return next();
    }
    return req.session.destroy(() => res.redirect('/login'));
  }
  res.redirect('/login');
}

// 管理员专用
function requireAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.type === 'admin') {
    return next();
  }
  res.redirect('/admin/login');
}

// 顶级管理员专用
function requireSuper(req, res, next) {
  if (req.session && req.session.user && req.session.user.type === 'admin' && req.session.user.role === 'super') {
    return next();
  }
  res.redirect('/admin/login');
}

// 进入平台前，完成必要的账号设置。
function requirePasswordChanged(req, res, next) {
  const user = req.session && req.session.user;
  if (user && user.mustChangePassword) {
    return res.redirect('/change-password');
  }
  if (user && user.type === 'student' && !user.nickname?.trim()) {
    return res.redirect('/change-nickname');
  }
  next();
}

module.exports = { requireStudent, requireAdmin, requireSuper, requirePasswordChanged };
