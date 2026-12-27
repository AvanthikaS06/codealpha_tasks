const router = require('express').Router();
const bcrypt = require('bcrypt');
module.exports = db => {
  const fails = new Map();
  const dummy = bcrypt.hashSync('not-a-real-password', 12);
  const text = v => typeof v === 'string' ? v : '';
  const fail = (res, status, error) => res.status(status).json({ error });
  const find = id => db.prepare('SELECT full_name,username,email FROM users WHERE id=?').get(id);
  const signIn = (req, res, next, id, status) => req.session.regenerate(err => {
    if (err) return next(err);
    req.session.userId = id;
    res.status(status).json({ data: find(id) });
  });
  router.post('/register', async (req, res, next) => { try {
    const b = req.body || {}, name = text(b.full_name).trim(), username = text(b.username).trim(), email = text(b.email).trim().toLowerCase(), password = text(b.password);
    if (name.length < 2 || name.length > 80) return fail(res, 400, 'Please enter your full name');
    if (!/^\w{3,20}$/.test(username)) return fail(res, 400, 'Username needs 3 to 20 letters, numbers or _');
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Please enter a valid email');
    if (password.length < 8 || Buffer.byteLength(password) > 72) return fail(res, 400, 'Password needs 8 to 72 characters');
    if (password !== b.confirm) return fail(res, 400, 'Passwords do not match');
    const hash = await bcrypt.hash(password, 12);
    let id;
    try { id = Number(db.prepare('INSERT INTO users(full_name,username,email,password_hash) VALUES(?,?,?,?)').run(name, username, email, hash).lastInsertRowid); }
    catch (e) { if (/UNIQUE/.test(e.message)) return fail(res, 409, 'That email or username is already registered'); throw e; }
    signIn(req, res, next, id, 201);
  } catch (e) { next(e); } });
  router.post('/login', async (req, res, next) => { try {
    const email = text(req.body?.email).trim().toLowerCase(), now = Date.now();
    let f = fails.get(req.ip);
    if (!f || now > f.until) fails.set(req.ip, f = { n: 0, until: now + 900000 });
    if (f.n >= 10) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
    f.n++;
    const user = db.prepare('SELECT id,password_hash FROM users WHERE email=?').get(email);
    const ok = await bcrypt.compare(text(req.body?.password), user?.password_hash || dummy);
    if (!user || !ok) return fail(res, 401, 'Incorrect email or password');
    fails.delete(req.ip);
    signIn(req, res, next, user.id, 200);
  } catch (e) { next(e); } });
  router.post('/logout', (req, res, next) => req.session.destroy(err => err ? next(err) : res.clearCookie('sid').json({ data: true })));
  router.get('/me', (req, res) => res.json({ data: (req.session.userId && find(req.session.userId)) || null }));
  return router;
};
