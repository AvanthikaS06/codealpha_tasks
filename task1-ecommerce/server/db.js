const { DatabaseSync } = require('node:sqlite');
const seed = require('./seed');
module.exports = file => {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price>0), category TEXT NOT NULL, image_url TEXT, stock_quantity INTEGER NOT NULL CHECK(stock_quantity>=0),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, order_number TEXT UNIQUE NOT NULL, request_id TEXT UNIQUE,
    customer_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL,
    pincode TEXT NOT NULL, total_amount INTEGER NOT NULL, payment_method TEXT NOT NULL, order_status TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
    product_id INTEGER NOT NULL REFERENCES products(id), product_name TEXT NOT NULL, unit_price INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity>0), subtotal INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS i_cat ON products(category);
  CREATE INDEX IF NOT EXISTS i_item ON order_items(order_id);`);
  // upgrades a store.db made before accounts existed
  if (!db.prepare('PRAGMA table_info(orders)').all().some(c => c.name === 'user_id')) db.exec('ALTER TABLE orders ADD COLUMN user_id INTEGER REFERENCES users(id)');
  db.exec('CREATE INDEX IF NOT EXISTS i_user ON orders(user_id)');
  if (!db.prepare('SELECT 1 FROM products').get()) {
    const add = db.prepare('INSERT INTO products(name,category,price,stock_quantity,description,image_url) VALUES(?,?,?,?,?,?)');
    seed.forEach((p, i) => add.run(...p, `/assets/p${i + 1}.svg`));
  }
  return db;
};
