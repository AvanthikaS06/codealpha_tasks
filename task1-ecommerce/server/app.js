const express = require('express');
const path = require('node:path');
const session = require('express-session');
const { randomBytes } = require('node:crypto');
const openDb = require('./db');
exports.createApp = file => {
  const db = openDb(file), app = express();
  app.locals.db = db;
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com" }); next(); });
  app.use(express.json({ limit: '20kb' }));
  app.use('/api', session({ store: require('./sessionStore')(db, session), secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
    name: 'sid', resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 86400000 } }));
  app.use('/api/auth', require('./auth')(db));
  app.use('/api/products', require('./products')(db));
  app.use('/api/orders', require('./orders')(db));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(express.static(path.join(__dirname, '../public')));
  app.use((err, req, res, next) => { if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? 'Invalid request' : 'Something went wrong. Please try again.' }); });
  return app;
};
