// Optional: npm run seed  -> adds 3 demo users (password: Demo1234) with posts.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db')(process.env.DB_PATH || './data/social.db');
const hash = bcrypt.hashSync('Demo1234', 10);
const demo = [['mara', 'Mara Vale', 'collage, film grain, red things.'], ['jo', 'Jo Reyes', 'poems on receipts.'], ['ines', 'Ines Duarte', 'portraits & small rituals.']];
demo.forEach(([u, dn, bio], i) => {
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(u)) return;
  const id = db.prepare('INSERT INTO users (username,email,password_hash,display_name,bio,profile_picture) VALUES (?,?,?,?,?,?)')
    .run(u, `${u}@example.com`, hash, dn, bio, `https://picsum.photos/seed/${u}/300`).lastInsertRowid;
  for (let k = 0; k < 3; k++)
    db.prepare('INSERT INTO posts (user_id,caption,image_url) VALUES (?,?,?)').run(id, `${dn.split(' ')[0]} — study no. ${k + 1}`, `https://picsum.photos/seed/${u}${k}/700/900`);
});
console.log('Seeded demo users: mara, jo, ines (password Demo1234)');
