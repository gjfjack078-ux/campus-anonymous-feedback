const multer = require('multer');
const { randomUUID } = require('crypto');
const limit = 10 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: limit + 1, fields: 0 } }).single('file');

function valid(data, ext) {
  if (ext === 'pdf') return data.subarray(0,5).toString() === '%PDF-';
  const legacy = { doc:'WordDocument', xls:'Workbook', ppt:'PowerPoint Document' };
  if (Object.hasOwn(legacy, ext)) return data.subarray(0,8).toString('hex') === 'd0cf11e0a1b11ae1'
    && data.includes(Buffer.from(legacy[ext], 'utf16le'));
  const parts = { docx:'word/document.xml', xlsx:'xl/workbook.xml', pptx:'ppt/presentation.xml' };
  return Object.hasOwn(parts, ext) && data.readUInt32LE(0) === 0x04034b50
    && data.includes('[Content_Types].xml') && data.includes(parts[ext]) && !data.includes('vbaProject.bin');
}

const meta = 'id,name,size';
function selection(db, req, draft) {
  const ids = req.body.document_ids;
  const user = req.session.user.id;
  if (ids == null) return draft ? db.prepare('SELECT '+meta+' FROM post_files WHERE draft_id=?').all(draft.id) : [];
  let list;
  try { list = JSON.parse(ids); } catch { return null; }
  if (!Array.isArray(list) || list.some(id=>typeof id !== 'string')) return null;
  const find = db.prepare('SELECT '+meta+' FROM post_files WHERE id=? AND owner=? AND post_id IS NULL AND note_id IS NULL AND (draft_id IS NULL OR draft_id=?)');
  const files = [...new Set(list)].map(id=>find.get(id,user,draft?.id || 0));
  return files.every(Boolean) ? files : null;
}

function attach(db, files, draftId, postId = null) {
  const update = db.prepare('UPDATE post_files SET draft_id=?,post_id=? WHERE id=? AND post_id IS NULL AND note_id IS NULL AND (draft_id IS NULL OR draft_id=?)');
  for (const file of files) {
    if (!update.run(postId ? null : draftId,postId,file.id,draftId).changes) throw Error('附件已变化');
  }
  if (draftId) db.prepare('DELETE FROM post_files WHERE draft_id=? AND id NOT IN (SELECT value FROM json_each(?))').run(draftId,JSON.stringify(files.map(f=>f.id)));
}

function register(app, db, auth) {
  app.locals.postFiles = id => db.prepare('SELECT '+meta+' FROM post_files WHERE post_id=?').all(id);
  app.locals.draftFiles = id => db.prepare('SELECT '+meta+' FROM post_files WHERE draft_id=?').all(id);
  function expire() {
    db.prepare("DELETE FROM post_files WHERE draft_id IS NULL AND post_id IS NULL AND note_id IS NULL AND created_at < datetime('now','-1 day')").run();
  }
  setInterval(expire,3600000).unref();
  app.post('/student/post-files', ...auth, (req,res) => {
    upload(req,res,error=>{
      if (error || !req.file || req.file.size > limit) return res.status(400).json({error:'每个文件最大 10 MB，请检查文件大小。'});
      const {buffer,size,originalname} = req.file;
      const name = Buffer.from(originalname,'latin1').toString('utf8').replace(/[\\/\x00-\x1f\u202a-\u202e]/g,'_');
      const ext = name.split('.').pop().toLowerCase();
      if (size < 5 || !name.includes('.') || name.length > 255 || !valid(buffer,ext)) return res.status(400).json({error:'请上传有效的 PDF、Word、Excel 或 PowerPoint 文件。'});
      const id = randomUUID();
      try {
        db.prepare('INSERT INTO post_files(id,owner,name,size,body) VALUES(?,?,?,?,?)').run(id,req.session.user.id,name,size,buffer);
        res.json({id,name,size});
      } catch { res.status(500).json({error:'文件保存失败，请稍后重试。'}); }
    });
  });
  app.get('/post-files/:id', (req,res,next)=>req.session.user?.type==='admin' ? next() : auth[0](req,res,next), auth[1], (req,res)=>{
    const user = req.session.user;
    if (!user || !['admin','student'].includes(user.type)) return res.sendStatus(403);
    const file = db.prepare(`SELECT name,body FROM post_files f WHERE id=? AND
      ((post_id IS NULL AND owner=?) OR EXISTS(SELECT 1 FROM posts p WHERE p.id=f.post_id AND p.deleted_at IS NULL))`)
      .get(req.params.id,user.type==='student'?user.id:0);
    if (!file) return res.sendStatus(404);
    const view = /\.pdf$/i.test(file.name) && req.query.preview==='1';
    res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
      'Content-Type':view?'application/pdf':'application/octet-stream',
      'Content-Disposition':(view?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/'/g,'%27')});
    res.send(Buffer.from(file.body));
  });
}
module.exports = {register,selection,attach};
