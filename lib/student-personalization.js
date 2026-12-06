// 账号范围内的侧栏设置与草稿；不向其他用户暴露草稿或附件。
module.exports = function (app, db, auth, upload, cleanup, parseTags) {
  const [requireStudent, requirePasswordChanged] = auth;
  const own = (id, uid) => db.prepare('SELECT * FROM post_drafts WHERE id = ? AND user_id = ? AND published_post_id IS NULL').get(Number(id) || 0, uid);
  app.get('/student/sidebar-settings', requireStudent, requirePasswordChanged, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const row = db.prepare('SELECT sidebar FROM student_preferences WHERE user_id = ?').get(req.session.user.id);
    res.json(row ? JSON.parse(row.sidebar) : { order: [], collapsed: {} });
  });
  app.post('/student/sidebar-settings', requireStudent, requirePasswordChanged, (req, res) => {
    let value;
    try { value = JSON.parse(req.body.settings); } catch { return res.status(400).json({ error: '设置格式不正确' }); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return res.status(400).json({ error: '设置格式不正确' });
    const keys = ['following','notes','drafts','topics','recommend','announcements','guide','links','zone-topics'];
    const order = [...new Set((Array.isArray(value.order) ? value.order : []).filter(k => keys.includes(k)))];
    const collapsed = Object.fromEntries(keys.map(k => [k, !!(value.collapsed && value.collapsed[k])]));
    db.prepare('INSERT INTO student_preferences(user_id, sidebar) VALUES(?, ?) ON CONFLICT(user_id) DO UPDATE SET sidebar = excluded.sidebar').run(req.session.user.id, JSON.stringify({ order, collapsed }));
    res.json({ ok: true });
  });
  app.get('/student/notes', ...auth, (req, res) => {
    const notes = db.prepare('SELECT id,title,content,category,images,version,updated_at FROM student_notes WHERE user_id=? ORDER BY updated_at DESC,id DESC').all(req.session.user.id);
    res.set('Cache-Control', 'private, no-store').json({ notes: notes.map(note => ({ ...note, images: JSON.parse(note.images) })) });
  });
  app.post('/student/notes', ...auth, (req, res) => {
    upload.array('images', 9)(req, res, error => {
      const fail = (code, message) => { cleanup(req); return res.status(code).json({ error: message }); };
      if (error) return fail(400, '图片上传失败，请检查格式、大小和数量。');
      const uid = req.session.user.id;
      const { id, version } = req.body;
      const current = id && db.prepare('SELECT * FROM student_notes WHERE id=? AND user_id=?').get(Number(id), uid);
      if (id && !current) return fail(404, '找不到这条随手记。');
      if (current && current.version !== Number(version)) return fail(409, '这条随手记已更新，请重新打开。');
      const title = String(req.body.title || '').trim();
      const content = String(req.body.content || '').trim();
      const category = String(req.body.category || '').trim();
      if (title.length > 40 || content.length > 800 || category.length > 20) return fail(400, '标题限 40 字，正文限 800 字，分类限 20 字。');
      let keep;
      try { keep = JSON.parse(req.body.keep || '[]'); } catch { return fail(400, '图片信息有误。'); }
      const existing = current ? JSON.parse(current.images) : [];
      if (!Array.isArray(keep) || keep.some(path => !existing.includes(path))) return fail(400, '图片不属于这条随手记。');
      const images = [...new Set(keep), ...(req.files || []).map(file => '/uploads/' + file.filename)];
      if (images.length > 9 || (!title && !content && !images.length)) return fail(400, '请添加文字或照片，照片最多 9 张。');
      const fields = [title, content, category, JSON.stringify(images)];
      try {
        let saved = Number(id);
        if (current) {
          db.prepare("UPDATE student_notes SET title=?,content=?,category=?,images=?,version=version+1,updated_at=datetime('now','localtime') WHERE id=? AND user_id=?").run(...fields, saved, uid);
        } else {
          saved = Number(db.prepare('INSERT INTO student_notes(title,content,category,images,user_id) VALUES(?,?,?,?,?)').run(...fields, uid).lastInsertRowid);
        }
        res.json({ id: saved });
      } catch { return fail(500, '保存失败，请重试。'); }
    });
  });
  app.post('/student/drafts/:id/move-to-notes', ...auth, (req, res) => {
    const uid = req.session.user.id;
    db.exec('BEGIN IMMEDIATE');
    try {
      const draft = own(req.params.id, uid);
      if (!draft || draft.version !== Number(req.body.version)) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: '草稿已变化，请重新打开草稿箱。' });
      }
      db.prepare('INSERT INTO student_notes(user_id,title,content,images,updated_at) VALUES(?,?,?,?,?)').run(uid, draft.title, draft.content, draft.images, draft.updated_at);
      db.prepare('DELETE FROM post_drafts WHERE id=? AND user_id=?').run(draft.id, uid);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: '移动失败，草稿仍在草稿箱。' });
    }
  });
  app.get('/student/drafts', requireStudent, requirePasswordChanged, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ drafts: db.prepare('SELECT id, title, content, version, updated_at FROM post_drafts WHERE user_id = ? AND published_post_id IS NULL ORDER BY updated_at DESC, id DESC').all(req.session.user.id) });
  });
  app.post('/student/drafts', requireStudent, requirePasswordChanged, (req, res) => {
    upload.array('images', 9)(req, res, error => {
      const fail = (code, message) => { cleanup(req); return res.status(code).json({ error: message }); };
      if (error) return fail(400, '图片上传失败，请检查格式、大小及数量。');
      const uid = req.session.user.id;
      const key = String(req.body.draft_key || '').slice(0, 80);
      const current = req.body.draft_id ? own(req.body.draft_id, uid) : key ? db.prepare('SELECT * FROM post_drafts WHERE user_id=? AND client_key=? AND published_post_id IS NULL').get(uid, key) : null;
      if (req.body.draft_id && !current) return fail(404, '草稿不存在或已发布，请保留当前内容。');
      if (current && req.body.draft_id && Number(req.body.draft_version) !== current.version) return fail(409, '草稿已在其他页面更新，请保留当前内容并重新打开草稿。');
      const title = String(req.body.title || '').trim(), content = String(req.body.content || '').trim();
      if (title.length > 40 || content.length > 800) return fail(400, '标题最多 40 字，正文最多 800 字。');
      let keep = [];
      try { keep = JSON.parse(req.body.draft_images || '[]'); } catch { return fail(400, '附件信息不正确'); }
      if (!Array.isArray(keep) || keep.some(p => !current || !JSON.parse(current.images).includes(p))) return fail(400, '附件不属于当前草稿');
      const images = [...new Set(keep)].concat((req.files || []).map(f => '/uploads/' + f.filename));
      if (images.length > 9) return fail(400, '每份草稿最多保留 9 张图片。');
      if (!title && !content && !images.length) return fail(400, '先写一点内容或添加图片再保存吧。');
      const zone = req.body.zone === 'life' ? 'life' : 'study';
      const type = ['discussion','help','share','lost','secondhand'].includes(req.body.post_type) ? req.body.post_type : 'discussion';
      const data = [title, content, zone, parseTags(req.body.tags), type, req.body.help_solved === '1' ? '1' : '', req.body.is_anonymous === '1' ? 1 : 0, JSON.stringify(images)];
      try {
        let id;
        if (current) {
          const result = db.prepare("UPDATE post_drafts SET title=?,content=?,zone=?,tags=?,post_type=?,help_solved=?,is_anonymous=?,images=?,version=version+1,updated_at=datetime('now','localtime') WHERE id=? AND user_id=? AND version=? AND published_post_id IS NULL").run(...data, current.id, uid, current.version);
          if (!result.changes) return fail(409, '草稿发生更新冲突，请保留当前内容。');
          id = current.id;
        } else id = Number(db.prepare('INSERT INTO post_drafts(title,content,zone,tags,post_type,help_solved,is_anonymous,images,user_id,client_key) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...data, uid, key).lastInsertRowid);
        const saved = own(id, uid);
        res.json({ id, version: saved.version, images, updated_at: saved.updated_at });
      } catch (error) { cleanup(req); res.status(500).json({ error: '保存失败，请保留当前内容后重试。' }); }
    });
  });
};
