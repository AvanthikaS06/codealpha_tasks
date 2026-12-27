module.exports = (db, session) => new class extends session.Store {
  get(sid, done) { const row = db.prepare('SELECT data FROM sessions WHERE sid=? AND expires>?').get(sid, Date.now()); done(null, row ? JSON.parse(row.data) : null); }
  set(sid, data, done) {
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,?)').run(sid, JSON.stringify(data), Date.now() + data.cookie.originalMaxAge);
    done?.();
  }
  destroy(sid, done) { db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); done?.(); }
}();
