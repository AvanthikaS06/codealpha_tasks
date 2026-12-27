const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => '₹' + n.toLocaleString('en-IN');
const say = t => { $('#msg').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => $('#msg').textContent = '', 4000); };
const load = () => { try { const c = JSON.parse(localStorage.cart); return Array.isArray(c) ? c : []; } catch { return []; } };
const save = c => { localStorage.cart = JSON.stringify(c); count(); };
const count = () => $('#count').textContent = load().reduce((s, i) => s + i.qty, 0);
async function api(url, options) {
  const res = await fetch('/api' + url, options).catch(() => { throw Error('Cannot reach the server. Check that it is running.'); });
  const body = await res.json();
  if (res.status === 401 && ['checkout', 'account', 'confirmation'].includes(document.body.dataset.page)) location.href = '/login.html?next=' + document.body.dataset.page;
  if (!res.ok) throw Error(body.error);
  return body.data;
}
function add(p, n) {
  const cart = load(), item = cart.find(i => i.id === p.id), total = (item?.qty || 0) + n;
  if (!Number.isInteger(n) || n < 1 || total > p.stock_quantity) return say(`Only ${p.stock_quantity} in stock (check your cart)`);
  item ? item.qty = total : cart.push({ id: p.id, qty: n });
  save(cart); say(`${p.name} added to cart`);
}
const addButton = p => `<button data-add="${p.id}" ${p.stock_quantity ? '' : 'disabled'}>${p.stock_quantity ? 'Add to cart' : 'Out of stock'}</button>`;
let shown = [];
function cards(list) {
  shown = list;
  $('#grid').innerHTML = list.map(p => `<article class="card"><img src="${esc(p.image_url)}" alt="${esc(p.name)}"><h3>${esc(p.name)}</h3><p>${esc(p.category)}, <strong>${rs(p.price)}</strong></p><p>${esc(p.description)}</p><div class="row"><a href="/product.html?id=${p.id}">View details</a>${addButton(p)}</div></article>`).join('') || '<p>No products match. Try clearing a filter.</p>';
}
async function cartLines() {
  const all = await api('/products');
  const cart = load().flatMap(i => { const p = all.find(x => x.id === i.id); return p ? [{ ...i, p }] : []; });
  save(cart.map(({ id, qty }) => ({ id, qty })));
  return cart;
}
const total = lines => `<h2>Total: ${rs(lines.reduce((s, l) => s + l.p.price * l.qty, 0))}</h2>`;
async function drawCart() {
  const lines = await cartLines();
  $('#view').innerHTML = !lines.length ? '<p>Your cart is empty. <a href="/shop.html">Browse the shop</a></p>' : lines.map(({ p, qty }) =>
    `<div class="line"><img src="${esc(p.image_url)}" alt=""><span><strong>${esc(p.name)}</strong><br>${rs(p.price)} each${qty > p.stock_quantity ? `, only ${p.stock_quantity} left` : ''}</span><button data-step="-1" data-id="${p.id}" aria-label="Decrease">−</button><b>${qty}</b><button data-step="1" data-id="${p.id}" aria-label="Increase" ${qty >= p.stock_quantity ? 'disabled' : ''}>+</button><span>${rs(p.price * qty)}</span><button data-remove="${p.id}">Remove</button></div>`).join('') + total(lines) + '<a class="btn" href="/checkout.html">Proceed to checkout</a>';
}
const post = (url, data) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) });
const next = ['checkout', 'account'].includes(new URLSearchParams(location.search).get('next')) ? new URLSearchParams(location.search).get('next') : 'account';
async function authForm(url) {
  const form = $('#auth-form');
  document.querySelectorAll('main p a').forEach(a => a.href += '?next=' + next);
  form.onsubmit = async e => {
    e.preventDefault();
    try { await post(url, Object.fromEntries(new FormData(form))); location.href = `/${next}.html`; } catch (x) { say(x.message); }
  };
}
async function nav() {
  const user = await api('/auth/me');
  $('#auth').innerHTML = user ? `<span>Hi, ${esc(user.username)}</span><a href="/account.html">My Account</a><button id="logout">Logout</button>` : '<a href="/login.html">Login</a><a href="/signup.html">Sign Up</a>';
  if (user) $('#logout').onclick = () => post('/auth/logout').then(() => location.href = '/').catch(x => say(x.message));
  return user;
}
const pages = {
  login: () => authForm('/auth/login'),
  signup: () => authForm('/auth/register'),
  async account() {
    const user = await nav();
    if (!user) return location.href = '/login.html?next=account';
    const orders = await api('/orders');
    $('#view').innerHTML = `<div class="panel">${esc(user.full_name)}<br>${esc(user.email)}</div><h2>Previous orders</h2>` + (orders.map(o =>
      `<div class="panel"><a href="/confirmation.html?order=${esc(o.order_number)}">${esc(o.order_number)}</a><br>${esc(o.created_at.slice(0, 10))}, ${esc(o.order_status)}, ${rs(o.total_amount)}<br>${o.items.map(i => `${esc(i.product_name)} × ${i.quantity}`).join(', ')}</div>`).join('') || '<p>No orders yet. <a href="/shop.html">Browse the shop</a></p>');
  },
  async home() { cards((await api('/products')).slice(0, 4)); },
  async shop() {
    const f = $('#filters');
    for (const [k, v] of new URLSearchParams(location.search)) if (f.elements[k]) f.elements[k].value = v;
    const run = async () => cards(await api('/products?' + new URLSearchParams(new FormData(f))));
    f.onsubmit = e => { e.preventDefault(); run().catch(x => say(x.message)); };
    await run();
  },
  async product() {
    const p = await api('/products/' + encodeURIComponent(new URLSearchParams(location.search).get('id')));
    shown = [p];
    $('#view').innerHTML = `<div class="hero"><img src="${esc(p.image_url)}" alt="${esc(p.name)}"><div class="panel"><h1>${esc(p.name)}</h1><p>${esc(p.category)}</p><h2>${rs(p.price)}</h2><p>${esc(p.description)}</p><p>${p.stock_quantity ? p.stock_quantity + ' available' : 'Out of stock'}</p><label>Quantity <input id="qty" type="number" value="1" min="1" max="${p.stock_quantity}"></label> ${addButton(p)}</div></div>`;
  },
  cart: drawCart,
  async checkout() {
    if (!await nav()) return location.href = '/login.html?next=checkout';
    const lines = await cartLines(), form = $('#order');
    if (!lines.length) return $('#view').innerHTML = 'Your cart is empty. <a href="/shop.html">Add something first</a>';
    $('#view').innerHTML = '<div class="panel">' + lines.map(({ p, qty }) => `<p>${esc(p.name)}: ${qty} × ${rs(p.price)} = ${rs(qty * p.price)}</p>`).join('') + total(lines) + '</div>';
    form.hidden = false;
    const request_id = Date.now() + '-' + Math.random().toString(36).slice(2);
    form.onsubmit = async e => {
      e.preventDefault(); const button = form.querySelector('button'); button.disabled = true;
      try {
        const order = await api('/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), items: load(), request_id }) });
        save([]); location.href = '/confirmation.html?order=' + order.order_number;
      } catch (x) { say(x.message); button.disabled = false; }
    };
  },
  async confirmation() {
    const o = await api('/orders/number/' + encodeURIComponent(new URLSearchParams(location.search).get('order')));
    $('#view').innerHTML = `<h1>Thank you, ${esc(o.customer_name)} ♥</h1><div class="panel"><p>Order <strong>${esc(o.order_number)}</strong><br>${new Date(o.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN')}<br>Status: ${esc(o.order_status)}, ${esc(o.payment_method)}</p>${o.items.map(i => `<p>${esc(i.product_name)}: ${i.quantity} × ${rs(i.unit_price)} = ${rs(i.subtotal)}</p>`).join('')}<h2>Total: ${rs(o.total_amount)}</h2></div><a class="btn" href="/shop.html">Keep shopping</a>`;
  }
};
document.addEventListener('click', async e => {
  const d = e.target.dataset;
  if (d.add) add(shown.find(p => p.id === +d.add), $('#qty') ? Number($('#qty').value) : 1);
  if (d.step || d.remove) {
    let cart = load();
    if (d.remove) cart = cart.filter(i => i.id !== +d.remove);
    else { const item = cart.find(i => i.id === +d.id); item.qty = Math.max(1, item.qty + +d.step); }
    save(cart); drawCart().catch(x => say(x.message));
  }
});
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
count();
nav().catch(() => {});
pages[document.body.dataset.page]().catch(x => { say(x.message); const v = $('#view') || $('#grid'); if (v) v.textContent = x.message; });
