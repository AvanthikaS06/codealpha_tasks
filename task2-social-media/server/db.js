// Opens (and on first run, creates) the SQLite database, then applies schema.sql.
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
module.exports = function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  return db;
};
