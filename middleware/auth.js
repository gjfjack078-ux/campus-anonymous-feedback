// 鉴权中间件

// 学生专用
function requireStudent(req, res, next) {
  if (req.session && req.session.user && req.session.user.type === 'student') {
    return next();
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

// 已登录但未修改初始密码时，强制跳转到改密页
function requirePasswordChanged(req, res, next) {
  if (req.session && req.session.user && req.session.user.mustChangePassword) {
    return res.redirect('/change-password');
  }
  next();
}

module.exports = { requireStudent, requireAdmin, requireSuper, requirePasswordChanged };
