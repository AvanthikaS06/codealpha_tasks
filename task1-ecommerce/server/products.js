const router = require('express').Router();
const SORT = { low: 'price ASC', high: 'price DESC', new: 'created_at DESC, id DESC', az: 'name ASC' };
module.exports = db => {
  const list = (req, res) => {
    const q = { ...req.query, ...req.params }, where = [], args = [];
    const text = String(q.search || q.q || '').slice(0, 60);
    if (text) { where.push('instr(lower(name), lower(?))>0'); args.push(text); }
    if (q.category) { where.push('category=?'); args.push(String(q.category)); }
    for (const [key, op] of [['min', '>='], ['max', '<=']]) if (q[key]) {
      const n = Number(q[key]);
      if (!(n >= 0)) return res.status(400).json({ error: `${key} price must be a positive number` });
      where.push(`price${op}?`); args.push(n);
    }
    res.json({ data: db.prepare(`SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${Object.hasOwn(SORT, q.sort) ? SORT[q.sort] : SORT.new}`).all(...args) });
  };
  router.get('/', list);
  router.get('/search', list);
  router.get('/category/:category', list);
  router.get('/:id', (req, res) => {
    const p = db.prepare('SELECT * FROM products WHERE id=?').get(Number(req.params.id) || 0);
    p ? res.json({ data: p }) : res.status(404).json({ error: 'Product not found' });
  });
  return router;
};
