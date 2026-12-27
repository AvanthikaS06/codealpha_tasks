const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const URL_RE = /^https?:\/\/[^\s]{3,1000}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
// Check the real file bytes (not just the name/type the browser claims).
function looksLikeImage(file) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  return (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP');
}

module.exports = function createApp(db, opts = {}) {
  const uploadDir = path.resolve(opts.uploadDir || process.env.UPLOAD_DIR || './uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadDir,
      filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + TYPES[file.mimetype]),
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => (TYPES[file.mimetype] ? cb(null, true) : cb(Object.assign(new Error('Only JPG, PNG or WEBP images are allowed'), { status: 400 }))),
  });
  const removeFile = (rel) => { if (rel && rel.startsWith('/uploads/')) fs.unlink(path.join(uploadDir, path.basename(rel)), () => {}); };

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; img-src * data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '20kb' }));
  app.use(session({
    name: 'sid',
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 864e5 },
  }));

  const need = (req, res, next) => (req.session.uid ? next() : bad(res, 'Please log in first', 401));
  const pid = (req) => Number.parseInt(req.params.id, 10);
  const me = (req) => req.session.uid || 0;

  const userQ = db.prepare(`SELECT id,username,display_name,bio,profile_picture,created_at,
    (SELECT COUNT(*) FROM posts WHERE user_id=u.id) post_count,
    (SELECT COUNT(*) FROM follows WHERE following_id=u.id) follower_count,
    (SELECT COUNT(*) FROM follows WHERE follower_id=u.id) following_count,
    EXISTS(SELECT 1 FROM follows WHERE follower_id=@me AND following_id=u.id) is_following FROM users u`);
  const fixU = (r) => r && { ...r, is_following: !!r.is_following };
  const getUser = (id, viewer) => fixU(db.prepare(userQ.source + ' WHERE id=@id').get({ id, me: viewer }));

  const POSTQ = `SELECT p.id,p.caption,p.image_url,p.created_at,u.id user_id,u.username,u.display_name,u.profile_picture,
    (SELECT COUNT(*) FROM likes WHERE post_id=p.id) like_count,
    (SELECT COUNT(*) FROM comments WHERE post_id=p.id) comment_count,
    EXISTS(SELECT 1 FROM likes WHERE post_id=p.id AND user_id=@me) liked
    FROM posts p JOIN users u ON u.id=p.user_id`;
  const fixP = (r) => r && { ...r, liked: !!r.liked };
  const getPost = (id, viewer) => fixP(db.prepare(POSTQ + ' WHERE p.id=@id').get({ id, me: viewer }));

  // ---------- AUTH ----------
  app.post('/api/auth/register', (req, res) => {
    const { username, email, password, confirm_password } = req.body || {};
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username || '')) return bad(res, 'Username must be 3-20 letters, numbers or underscores');
    if (!EMAIL_RE.test(email || '')) return bad(res, 'Enter a valid email address');
    if (typeof password !== 'string' || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
      return bad(res, 'Password must be 8+ characters with a letter and a number');
    if (password !== confirm_password) return bad(res, 'Passwords do not match');
    try {
      const hash = bcrypt.hashSync(password, 10);
      const r = db.prepare('INSERT INTO users (username,email,password_hash,display_name,profile_picture) VALUES (?,?,?,?,?)')
        .run(username, email.toLowerCase(), hash, username, `https://picsum.photos/seed/${username}/300`);
      req.session.regenerate((err) => {
        if (err) return bad(res, 'Session error', 500);
        req.session.uid = r.lastInsertRowid;
        res.status(201).json({ user: getUser(r.lastInsertRowid, r.lastInsertRowid) });
      });
    } catch (e) {
      if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return bad(res, /email/.test(e.message) ? 'Email already registered' : 'Username already taken', 409);
      throw e;
    }
  });
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    const u = typeof username === 'string' && typeof password === 'string'
      ? db.prepare('SELECT id,password_hash FROM users WHERE username=? OR email=?').get(username, username.toLowerCase()) : null;
    if (!u || !bcrypt.compareSync(password, u.password_hash)) return bad(res, 'Invalid username or password', 401);
    req.session.regenerate((err) => {
      if (err) return bad(res, 'Session error', 500);
      req.session.uid = u.id;
      res.json({ user: getUser(u.id, u.id) });
    });
  });
  app.post('/api/auth/logout', (req, res) => req.session.destroy(() => { res.clearCookie('sid'); res.json({ ok: true }); }));
  app.get('/api/auth/me', need, (req, res) => res.json({ user: getUser(me(req), me(req)) }));

  // ---------- USERS ----------
  app.get('/api/users', need, (req, res) => {
    const q = `%${String(req.query.q || '').replace(/[%_]/g, '')}%`;
    const rows = db.prepare(userQ.source + ' WHERE id <> @me AND (username LIKE @q OR display_name LIKE @q) ORDER BY follower_count DESC, id LIMIT 30').all({ me: me(req), q });
    res.json({ users: rows.map(fixU) });
  });
  app.get('/api/users/:id', need, (req, res) => {
    const u = getUser(pid(req), me(req));
    u ? res.json({ user: u }) : bad(res, 'User not found', 404);
  });
  app.put('/api/users/:id', need, (req, res) => {
    if (pid(req) !== me(req)) return bad(res, 'You can only edit your own profile', 403);
    const { display_name, bio, profile_picture } = req.body || {};
    const dn = String(display_name ?? '').trim(), b = String(bio ?? '').trim(), pic = String(profile_picture ?? '').trim();
    if (!dn || dn.length > 50) return bad(res, 'Display name must be 1-50 characters');
    if (b.length > 300) return bad(res, 'Bio can be at most 300 characters');
    if (!URL_RE.test(pic)) return bad(res, 'Profile picture must be an http(s) image URL');
    db.prepare('UPDATE users SET display_name=?,bio=?,profile_picture=? WHERE id=?').run(dn, b, pic, me(req));
    res.json({ user: getUser(me(req), me(req)) });
  });
  app.get('/api/users/:id/posts', need, (req, res) => {
    if (!getUser(pid(req), 0)) return bad(res, 'User not found', 404);
    res.json({ posts: db.prepare(POSTQ + ' WHERE p.user_id=@uid ORDER BY p.id DESC').all({ me: me(req), uid: pid(req) }).map(fixP) });
  });
  const listUsers = (col, other) => (req, res) => {
    if (!getUser(pid(req), 0)) return bad(res, 'User not found', 404);
    const rows = db.prepare(userQ.source + ` WHERE id IN (SELECT ${other} FROM follows WHERE ${col}=@id) ORDER BY id DESC`).all({ me: me(req), id: pid(req) });
    res.json({ users: rows.map(fixU) });
  };
  app.get('/api/users/:id/followers', need, listUsers('following_id', 'follower_id'));
  app.get('/api/users/:id/following', need, listUsers('follower_id', 'following_id'));

  // ---------- FOLLOWS ----------
  const followState = (target, viewer) => { const u = getUser(target, viewer); return { is_following: u.is_following, follower_count: u.follower_count }; };
  app.get('/api/users/:id/follow-status', need, (req, res) => {
    if (!getUser(pid(req), 0)) return bad(res, 'User not found', 404);
    res.json(followState(pid(req), me(req)));
  });
  app.post('/api/users/:id/follow', need, (req, res) => {
    const t = pid(req);
    if (t === me(req)) return bad(res, 'You cannot follow yourself');
    if (!getUser(t, 0)) return bad(res, 'User not found', 404);
    const r = db.prepare('INSERT OR IGNORE INTO follows (follower_id,following_id) VALUES (?,?)').run(me(req), t);
    if (!r.changes) return res.status(409).json({ error: 'Already following', ...followState(t, me(req)) });
    res.status(201).json(followState(t, me(req)));
  });
  app.delete('/api/users/:id/follow', need, (req, res) => {
    const r = db.prepare('DELETE FROM follows WHERE follower_id=? AND following_id=?').run(me(req), pid(req));
    if (!r.changes) return bad(res, 'You are not following this user', 404);
    res.json(followState(pid(req), me(req)));
  });

  // ---------- POSTS ----------
  app.get('/api/posts', need, (req, res) =>
    res.json({ posts: db.prepare(POSTQ + ' ORDER BY p.id DESC LIMIT 60').all({ me: me(req) }).map(fixP) }));
  app.post('/api/posts', need, upload.single('image'), (req, res) => {
    const file = req.file;
    const fail = (msg) => { if (file) fs.unlink(file.path, () => {}); return bad(res, msg); };
    if (!file) return bad(res, 'Please choose an image to upload');
    if (!looksLikeImage(file.path)) return fail('That file is not a valid JPG, PNG or WEBP image');
    const caption = String(req.body?.caption ?? '').trim();
    if (!caption || caption.length > 500) return fail('Caption must be 1-500 characters');
    const r = db.prepare('INSERT INTO posts (user_id,caption,image_url) VALUES (?,?,?)').run(me(req), caption, '/uploads/' + file.filename);
    res.status(201).json({ post: getPost(r.lastInsertRowid, me(req)) });
  });
  app.get('/api/posts/:id', need, (req, res) => {
    const p = getPost(pid(req), me(req));
    p ? res.json({ post: p }) : bad(res, 'Post not found', 404);
  });
  app.delete('/api/posts/:id', need, (req, res) => {
    const p = db.prepare('SELECT user_id,image_url FROM posts WHERE id=?').get(pid(req));
    if (!p) return bad(res, 'Post not found', 404);
    if (p.user_id !== me(req)) return bad(res, 'You can only delete your own posts', 403);
    db.prepare('DELETE FROM posts WHERE id=?').run(pid(req)); // comments + likes cascade
    removeFile(p.image_url);
    res.json({ ok: true });
  });

  // ---------- COMMENTS ----------
  app.get('/api/posts/:id/comments', need, (req, res) => {
    if (!getPost(pid(req), 0)) return bad(res, 'Post not found', 404);
    res.json({ comments: db.prepare(`SELECT c.id,c.post_id,c.user_id,c.content,c.created_at,u.username,u.profile_picture
      FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.id`).all(pid(req)) });
  });
  app.post('/api/posts/:id/comments', need, (req, res) => {
    if (!getPost(pid(req), 0)) return bad(res, 'Post not found', 404);
    const content = String(req.body?.content ?? '').trim();
    if (!content || content.length > 300) return bad(res, 'Comment must be 1-300 characters');
    const r = db.prepare('INSERT INTO comments (post_id,user_id,content) VALUES (?,?,?)').run(pid(req), me(req), content);
    res.status(201).json({ comment: { id: r.lastInsertRowid, post_id: pid(req), content } });
  });
  app.delete('/api/comments/:id', need, (req, res) => {
    const c = db.prepare('SELECT user_id FROM comments WHERE id=?').get(pid(req));
    if (!c) return bad(res, 'Comment not found', 404);
    if (c.user_id !== me(req)) return bad(res, 'You can only delete your own comments', 403);
    db.prepare('DELETE FROM comments WHERE id=?').run(pid(req));
    res.json({ ok: true });
  });

  // ---------- LIKES ----------
  const likeState = (id, viewer) => { const p = getPost(id, viewer); return { liked: p.liked, like_count: p.like_count }; };
  app.post('/api/posts/:id/like', need, (req, res) => {
    if (!getPost(pid(req), 0)) return bad(res, 'Post not found', 404);
    const r = db.prepare('INSERT OR IGNORE INTO likes (post_id,user_id) VALUES (?,?)').run(pid(req), me(req));
    res.status(r.changes ? 201 : 409).json({ ...(r.changes ? {} : { error: 'Already liked' }), ...likeState(pid(req), me(req)) });
  });
  app.delete('/api/posts/:id/like', need, (req, res) => {
    if (!getPost(pid(req), 0)) return bad(res, 'Post not found', 404);
    db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(pid(req), me(req));
    res.json(likeState(pid(req), me(req)));
  });

  // ---------- STATIC + ERRORS ----------
  app.use('/api', (req, res) => bad(res, 'Not found', 404));
  app.use('/uploads', express.static(uploadDir, { fallthrough: false, index: false }));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return bad(res, 'Invalid JSON');
    if (err.code === 'LIMIT_FILE_SIZE') return bad(res, 'Image is too large (max 5 MB)', 413);
    if (err.name === 'MulterError') return bad(res, 'Upload failed: ' + err.message);
    if (err.status === 404) return bad(res, 'Not found', 404);
    if (err.status === 400) return bad(res, err.message);
    console.error(err);
    bad(res, 'Something went wrong on the server', 500);
  });
  return app;
};

  