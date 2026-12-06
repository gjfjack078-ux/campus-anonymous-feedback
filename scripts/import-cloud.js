const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync, backup } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { connect, transaction, setup, lockState, storeSnapshot, storeImage } = require('../db/cloud-storage');

const root = path.join(__dirname, '..');
const { DATABASE_URL, ADMIN_INITIAL_PASSWORD, STUDENT_INITIAL_PASSWORD } = process.env;

function resetKnownPasswords() {
  const newAdminHash = bcrypt.hashSync(ADMIN_INITIAL_PASSWORD, 10);
  const newStudentHash = bcrypt.hashSync(STUDENT_INITIAL_PASSWORD, 10);
  const updateAdmin = db.prepare('UPDATE admins SET password_hash = ?, must_change_password = 1 WHERE id = ?');
  const updateStudent = db.prepare('UPDATE students SET password_hash = ?, must_change_password = 1 WHERE id = ?');
  for (const admin of db.prepare('SELECT id, password_hash FROM admins').all()) {
    if (bcrypt.compareSync('admin123', admin.password_hash)) updateAdmin.run(newAdminHash, admin.id);
  }
  for (const student of db.prepare('SELECT id, student_no, password_hash, must_change_password FROM students').all()) {
    const knownDefault = student.must_change_password && bcrypt.compareSync('123456', student.password_hash);
    const demoDefault = /^DEMO00[1-5]$/.test(student.student_no) && bcrypt.compareSync('demo1234', student.password_hash);
    if (knownDefault || demoDefault) updateStudent.run(newStudentHash, student.id);
  }
  db.exec('DELETE FROM sessions');
}

function imagePaths() {
  return db.prepare(`
    SELECT file_path AS file FROM post_images
    UNION SELECT file_path FROM comment_images
    UNION SELECT file_path FROM letter_images
    UNION SELECT value FROM post_drafts, json_each(images) WHERE type = 'text'
    UNION SELECT value FROM student_notes, json_each(images) WHERE type = 'text'
  `).all().map(row => row.file);
}

async function main() {
  if (!DATABASE_URL || (ADMIN_INITIAL_PASSWORD || '').length < 16 || (STUDENT_INITIAL_PASSWORD || '').length < 16) {
    throw new Error('请设置 DATABASE_URL、ADMIN_INITIAL_PASSWORD 和 STUDENT_INITIAL_PASSWORD。两项密码至少 16 个字符。');
  }
  const sourceDir = process.env.DATA_DIR || path.join(root, 'db');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-import-'));
  const copiedFile = path.join(tempDir, 'copy.db');
  const pool = connect(DATABASE_URL);
  try {
    const source = new DatabaseSync(path.join(sourceDir, 'data.db'), { readOnly: true });
    try {
      await backup(source, copiedFile);
    } finally {
      source.close();
    }
    db.restore(path.join(tempDir, 'data.db'), fs.readFileSync(copiedFile));
    db.migrate();
    resetKnownPasswords();
    const missing = [];
    let imageCount = 0;
    await transaction(pool, async client => {
      await setup(client);
      if ((await lockState(client)).initialized) throw new Error('云端已有数据，已取消导入。');
      for (const file of imagePaths()) {
        const isUpload = file?.startsWith('/uploads/');
        const name = isUpload ? file.slice('/uploads/'.length) : file;
        if (!name || !/^[a-z0-9][a-z0-9._-]*\.[a-z0-9]+$/i.test(name)) {
          missing.push(file);
          continue;
        }
        const folder = isUpload
          ? path.join(process.env.DATA_DIR || path.join(root, 'public'), 'uploads')
          : path.join(sourceDir, 'letter-attachments');
        const absolute = path.join(folder, name);
        if (!fs.existsSync(absolute)) {
          missing.push(file);
          continue;
        }
        await storeImage(client, isUpload ? 'uploads' : 'letters', name, fs.readFileSync(absolute));
        imageCount += 1;
      }
      await storeSnapshot(client, db.snapshot());
    });
    console.log(`已导入数据库及 ${imageCount} 个图片文件。`);
    if (missing.length) console.warn(`原有记录中有 ${missing.length} 个无法读取的图片文件，已保留记录。`);
  } finally {
    db.close();
    await pool.end();
    // The only files created here are the two SQLite copies and SQLite sidecars.
    for (const name of fs.readdirSync(tempDir)) fs.unlinkSync(path.join(tempDir, name));
    fs.rmdirSync(tempDir);
  }
}

main().catch(error => {
  console.error('[导入失败]', error.message);
  process.exitCode = 1;
});
