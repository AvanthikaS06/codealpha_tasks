const router = require('express').Router();
const { randomBytes } = require('node:crypto');
const RULES = { customer_name: /^.{2,80}$/, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, phone: /^[6-9]\d{9}$/,
  address: /^[\s\S]{5,250}$/, city: /^.{2,60}$/, state: /^.{2,60}$/, pincode: /^[1-9]\d{5}$/ };
module.exports = db => {
  const view = o => { const { request_id, id, user_id, ...safe } = o;
    return { ...safe, items: db.prepare('SELECT product_name,unit_price,quantity,subtotal FROM order_items WHERE order_id=?').all(id) }; };
  router.use((req, res, next) => req.session.userId ? next() : res.status(401).json({ error: 'Please log in to continue' }));
  router.get('/', (req, res) => res.json({ data: db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.session.userId).map(view) }));
  router.post('/', (req, res, next) => {
    const b = req.body || {}, c = {};
    const fail = (status, error) => res.status(status).json({ error });
    for (const [key, rule] of Object.entries(RULES)) {
      c[key] = String(b[key] ?? '').trim();
      if (!rule.test(c[key])) return fail(400, `Please enter a valid ${key.replace('_', ' ')}`);
    }
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) return fail(400, 'Your cart is empty');
    if (!/^[\w-]{8,64}$/.test(b.request_id || '')) return fail(400, 'Missing request id');
    const qty = new Map();
    for (const item of b.items) {
      if (!Number.isInteger(item?.id) || !Number.isInteger(item.qty) || item.qty < 1) return fail(400, 'Invalid cart item');
      qty.set(item.id, (qty.get(item.id) || 0) + item.qty);
    }
    try {
      const old = db.prepare('SELECT * FROM orders WHERE request_id=?').get(b.request_id);
      if (old) return old.user_id === req.session.userId ? res.json({ data: view(old) }) : fail(409, 'Order already submitted');
      db.exec('BEGIN IMMEDIATE');
      const lines = [];
      for (const [id, n] of qty) {
        const p = db.prepare('SELECT * FROM products WHERE id=?').get(id);
        if (!p || p.stock_quantity < n) { db.exec('ROLLBACK'); return fail(409, p ? `Only ${p.stock_quantity} of ${p.name} left` : 'A product in your cart no longer exists'); }
        lines.push([id, p.name, p.price, n, p.price * n]);
      }
      const number = 'ORD-' + randomBytes(8).toString('hex').toUpperCase();
      const { lastInsertRowid } = db.prepare(`INSERT INTO orders(order_number,request_id,user_id,${Object.keys(RULES)},total_amount,payment_method,order_status)
        VALUES(${Array(13).fill('?')})`).run(number, b.request_id, req.session.userId, ...Object.values(c), lines.reduce((s, l) => s + l[4], 0), 'Cash on Delivery (demo)', 'Placed');
      for (const l of lines) {
        db.prepare('INSERT INTO order_items(order_id,product_id,product_name,unit_price,quantity,subtotal) VALUES(?,?,?,?,?,?)').run(lastInsertRowid, ...l);
        db.prepare('UPDATE products SET stock_quantity=stock_quantity-? WHERE id=?').run(l[3], l[0]);
      }
      db.exec('COMMIT');
      res.status(201).json({ data: view(db.prepare('SELECT * FROM orders WHERE id=?').get(lastInsertRowid)) });
    } catch (e) { if (db.isTransaction !== false) try { db.exec('ROLLBACK'); } catch {} next(e); }
  });
  const send = (res, o) => o ? res.json({ data: view(o) }) : res.status(404).json({ error: 'Order not found' });
  router.get('/number/:n', (req, res) => send(res, db.prepare('SELECT * FROM orders WHERE order_number=? AND user_id=?').get(req.params.n, req.session.userId)));
  router.get('/:id', (req, res) => send(res, db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(Number(req.params.id) || 0, req.session.userId)));
  return router;
};
