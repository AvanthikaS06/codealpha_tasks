(() => {
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const FB = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='400' height='500'><rect width='400' height='500' fill='#5a0a14'/><path d='M200 190l12 48 48 12-48 12-12 48-12-48-48-12 48-12z' fill='#F5EBDD'/></svg>");
document.addEventListener('error', (e) => { const t = e.target; if (t.tagName === 'IMG' && !t.dataset.f) { t.dataset.f = 1; t.src = FB; } }, true);
let tt; function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => (t.className = ''), 3200); }

async function api(p, o = {}) {
  let r, d;
  try {
    r = await fetch('/api' + p, { method: o.method || 'GET', headers: o.body ? { 'Content-Type': 'application/json' } : {}, body: o.form || (o.body ? JSON.stringify(o.body) : undefined), credentials: 'same-origin' });
    d = await r.json().catch(() => ({}));
  } catch { throw new Error('Cannot reach the server. Please try again.'); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Request failed'), { status: r.status });
  return d;
}
const page = document.body.dataset.page;
let me = null, cur = null;

function form(sel, fn) {
  const f = $(sel); if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = f.querySelector('[type=submit]'); if (b.disabled) return;
    b.disabled = true; const m = f.querySelector('.err'); if (m) m.textContent = '';
    try { await fn(Object.fromEntries(new FormData(f)), f); }
    catch (err) { m ? (m.textContent = err.message) : toast(err.message, 1); }
    finally { b.disabled = false; }
  });
}
const followBtn = (u) => `<button class="ghost" data-act="follow" data-uid="${u.id}" data-on="${u.is_following ? 1 : 0}">${u.is_following ? 'Following' : 'Follow'}</button>`;
const person = (u) => `<div class="row person"><a href="profile.html?id=${u.id}"><img class="av" src="${esc(u.profile_picture)}" alt=""><b>${esc(u.display_name)}</b> <span>@${esc(u.username)}</span></a>${me.id !== u.id ? followBtn(u) : ''}</div>`;
const xcard = (u) => `<article class="xcard"><a class="xpic" href="profile.html?id=${u.id}"><img src="${esc(u.profile_picture)}" alt=""></a><div><a class="xname" href="profile.html?id=${u.id}"><b>${esc(u.display_name)}</b><span>@${esc(u.username)}</span></a><p>${esc(u.bio) || '<i class="serif">no bio yet.</i>'}</p>${followBtn(u)}</div></article>`;
const likeLabel = (on, n) => `${on ? '♥' : '♡'} <b>${n}</b>`;
const card = (p, i) => `<article class="card c${i % 5}" data-id="${p.id}"><a class="img" href="post.html?id=${p.id}"><img src="${esc(p.image_url)}" alt="" loading="lazy"></a>
<div class="meta"><a class="who" href="profile.html?id=${p.user_id}"><img class="av" src="${esc(p.profile_picture)}" alt="">@${esc(p.username)}</a><time>${fmt(p.created_at)}</time></div>
<p class="cap">${esc(p.caption)}</p><div class="acts"><button data-act="like" class="${p.liked ? 'on' : ''}">${likeLabel(p.liked, p.like_count)}</button><a href="post.html?id=${p.id}">✎ ${p.comment_count}</a>${me.id === p.user_id ? '<button data-act="del">Delete</button>' : ''}</div></article>`;

function nav() {
  $('#nav').innerHTML = `<header class="nav"><a class="logo" href="${me ? 'home.html' : 'index.html'}">scarlet.</a><nav>${me
    ? '<a href="home.html">Home</a><a href="explore.html">Explore</a><button data-act="compose">Create</button><a href="profile.html">Profile</a><button data-act="logout">Logout</button>'
    : '<a href="login.html">Login</a><a href="register.html">Join</a>'}</nav></header>`;
}
function dialogs() {
  document.body.insertAdjacentHTML('beforeend', `<dialog id="compose"><form id="cf"><h2 class="serif">new post</h2><input id="file" name="image" type="file" accept="image/*" hidden>
<div id="drop" class="drop"><button type="button" class="btn" id="pick">Choose image</button><p class="note">JPG, PNG or WEBP · up to 5 MB</p></div>
<div id="prev" class="prev" hidden><img alt="Preview of your image"><div class="row"><button type="button" class="ghost" id="swap">Choose another</button><button type="button" class="ghost" id="rm">Remove</button></div></div>
<label>Caption<textarea name="caption" maxlength="500" rows="3" required></textarea></label><p class="err"></p><div class="row"><button type="button" class="ghost" data-close>Cancel</button><button class="btn" type="submit">Publish post</button></div></form></dialog>
<dialog id="editd"><form id="ef"><h2 class="serif">edit profile</h2><label>Display name<input name="display_name" maxlength="50" required></label><label>Bio<textarea name="bio" maxlength="300" rows="3"></textarea></label><label>Profile picture URL<input name="profile_picture" type="url" required></label><p class="err"></p><div class="row"><button type="button" class="ghost" data-close>Cancel</button><button class="btn" type="submit">Save</button></div></form></dialog>`);
  let prevUrl = null;
  const setPrev = (file) => {
    if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = null;
    $('#prev').hidden = !file; $('#drop').hidden = !!file;
    if (file) { prevUrl = URL.createObjectURL(file); $('#prev img').src = prevUrl; } else $('#file').value = '';
  };
  $('#pick').onclick = $('#swap').onclick = () => $('#file').click();
  $('#rm').onclick = () => setPrev(null);
  $('#file').onchange = (e) => {
    const f = e.target.files[0], err = $('#cf .err'); err.textContent = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { err.textContent = 'Please choose a JPG, PNG or WEBP image.'; return setPrev(null); }
    if (f.size > 5 * 1024 * 1024) { err.textContent = 'That image is over 5 MB.'; return setPrev(null); }
    setPrev(f);
  };
  $('#compose').addEventListener('close', () => { $('#cf').reset(); setPrev(null); $('#cf .err').textContent = ''; });
  form('#cf', async (d, f) => {
    const fd = new FormData(f);
    if (!fd.get('image') || !fd.get('image').size) throw new Error('Please choose an image first.');
    await api('/posts', { method: 'POST', form: fd });
    $('#compose').close(); toast('Post published'); page === 'home' ? loadFeed() : (location.href = 'home.html');
  });
  form('#ef', async (d) => { await api('/users/' + me.id, { method: 'PUT', body: d }); $('#editd').close(); toast('Profile updated'); loadProfile(); });
}

async function loadFeed(url = '/posts') {
  const el = $('#feed');
  try { const { posts } = await api(url); el.innerHTML = posts.length ? posts.map(card).join('') : '<p class="empty">Nothing here yet. Be the first — hit Create.</p>'; }
  catch (e) { el.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
async function loadPeople(q = '') {
  try { const { users } = await api('/users?q=' + encodeURIComponent(q)); $('#people').innerHTML = users.length ? users.map(xcard).join('') : '<p class="empty">No one found.</p>'; }
  catch (e) { $('#people').innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
let pid;
async function loadProfile() {
  try {
    const { user: u } = await api('/users/' + pid); cur = u;
    $('#profile').innerHTML = `<section class="phead"><span class="star" style="--s:90px;top:-30px;right:0;--r:15deg"></span><img class="pic" src="${esc(u.profile_picture)}" alt=""><div><p class="serif">@${esc(u.username)}</p><h1 class="big sm">${esc(u.display_name)}</h1><p class="bio">${esc(u.bio) || '<span class="serif">no bio yet.</span>'}</p><div class="stats"><span><b>${u.post_count}</b> posts</span><button data-act="show" data-k="followers"><b>${u.follower_count}</b> followers</button><button data-act="show" data-k="following"><b>${u.following_count}</b> following</button></div>${u.id === me.id ? '<button class="btn" data-act="edit">Edit profile</button>' : followBtn(u)}</div></section>`;
    loadFeed(`/users/${pid}/posts`);
  } catch (e) { $('#profile').innerHTML = `<p class="empty">${esc(e.message)} <a href="home.html">Back to feed</a></p>`; }
}
async function loadPost() {
  const id = new URLSearchParams(location.search).get('id');
  try {
    const [{ post: p }, { comments }] = await Promise.all([api('/posts/' + id), api(`/posts/${id}/comments`)]);
    $('#post').innerHTML = `<section class="detail" data-id="${p.id}"><div><img class="pimg" src="${esc(p.image_url)}" alt=""></div><div><div class="meta" style="padding:0"><a class="who" href="profile.html?id=${p.user_id}"><img class="av" src="${esc(p.profile_picture)}" alt="">@${esc(p.username)}</a><time>${fmt(p.created_at)}</time></div><p class="cap" style="padding:.8rem 0;font-size:1.3rem">${esc(p.caption)}</p><div class="acts" style="padding:0"><button data-act="like" class="${p.liked ? 'on' : ''}">${likeLabel(p.liked, p.like_count)}</button><span>✎ ${p.comment_count}</span>${me.id === p.user_id ? '<button data-act="del">Delete</button>' : ''}</div>
<ul class="cmts">${comments.length ? comments.map((c) => `<li class="cmt"><img class="av" src="${esc(c.profile_picture)}" alt=""><div><a href="profile.html?id=${c.user_id}">@${esc(c.username)}</a> ${esc(c.content)}<br><time>${fmt(c.created_at)}</time></div>${c.user_id === me.id ? `<button data-act="delc" data-cid="${c.id}" title="Delete comment">×</button>` : ''}</li>`).join('') : '<li class="serif">no comments yet — say something.</li>'}</ul>
<form id="cmf"><label>Add a comment<input name="content" maxlength="300" required autocomplete="off"></label><p class="err"></p><button class="btn" type="submit">Comment</button></form></div></section>`;
    form('#cmf', async (d) => { await api(`/posts/${id}/comments`, { method: 'POST', body: d }); loadPost(); });
  } catch (e) { $('#post').innerHTML = `<p class="empty">${esc(e.message)} <a href="home.html">Back to feed</a></p>`; }
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act],[data-close]'); if (!b) return;
  if (b.hasAttribute('data-close')) return b.closest('dialog').close();
  const a = b.dataset.act, holder = b.closest('[data-id]'), id = holder && holder.dataset.id;
  try {
    if (a === 'compose') $('#compose').showModal();
    else if (a === 'logout') { await api('/auth/logout', { method: 'POST' }); location.href = 'index.html'; }
    else if (a === 'like') {
      const r = await api(`/posts/${id}/like`, { method: b.classList.contains('on') ? 'DELETE' : 'POST' }).catch((err) => { if (err.status === 409) return api(`/posts/${id}`).then((x) => ({ liked: x.post.liked, like_count: x.post.like_count })); throw err; });
      b.classList.toggle('on', r.liked); b.innerHTML = likeLabel(r.liked, r.like_count);
    } else if (a === 'del') {
      if (!confirm('Delete this post?')) return;
      await api('/posts/' + id, { method: 'DELETE' }); toast('Post deleted');
      page === 'post' ? (location.href = 'home.html') : (holder.remove(), page === 'profile' && loadProfile());
    } else if (a === 'delc') { await api('/comments/' + b.dataset.cid, { method: 'DELETE' }); loadPost(); }
    else if (a === 'follow') {
      if (b.disabled) return; b.disabled = true;
      try {
        const r = await api(`/users/${b.dataset.uid}/follow`, { method: b.dataset.on === '1' ? 'DELETE' : 'POST' }).catch((err) => { if (err.status === 409 || err.status === 404) return api(`/users/${b.dataset.uid}/follow-status`); throw err; });
        b.dataset.on = r.is_following ? 1 : 0; b.textContent = r.is_following ? 'Following' : 'Follow';
        if (page === 'profile') loadProfile();
      } finally { b.disabled = false; }
    } else if (a === 'edit') { const f = $('#ef'); f.display_name.value = cur.display_name; f.bio.value = cur.bio; f.profile_picture.value = cur.profile_picture; $('#editd').showModal(); }
    else if (a === 'show') {
      const { users } = await api(`/users/${pid}/${b.dataset.k}`);
      $('#list').innerHTML = `<h2 class="serif">${b.dataset.k}</h2>` + (users.length ? users.map(person).join('') : `<p class="empty">No ${b.dataset.k} yet.</p>`);
    }
  } catch (err) { toast(err.message, 1); }
});

const pages = {
  landing() { if (me) { $('#cta').href = 'home.html'; $('#cta').textContent = 'Open your feed'; } },
  login() { form('#login', async (d) => { await api('/auth/login', { method: 'POST', body: d }); location.href = 'home.html'; }); },
  register() { form('#register', async (d) => { await api('/auth/register', { method: 'POST', body: d }); location.href = 'home.html'; }); },
  home() { loadFeed(); },
  explore() { loadPeople(); let t; $('#q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => loadPeople(e.target.value.trim()), 250); }); },
  profile() { pid = +(new URLSearchParams(location.search).get('id') || me.id); loadProfile(); },
  post() { loadPost(); },
};
(async () => {
  try { me = (await api('/auth/me')).user; } catch { me = null; }
  if (['home', 'explore', 'profile', 'post'].includes(page) && !me) return location.replace('login.html');
  if (['login', 'register'].includes(page) && me) return location.replace('home.html');
  nav(); if (me) dialogs();
  pages[page] && pages[page]();
})();
})();
