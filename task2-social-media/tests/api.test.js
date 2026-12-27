const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const open = require('../server/db');
const createApp = require('../server/app');

let srv, base, uploadDir;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
test.before(async () => {
  uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scarlet-up-'));
  srv = createApp(open(':memory:'), { uploadDir }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  base = 'http://127.0.0.1:' + srv.address().port;
});
test.after(() => srv.close());

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const isForm = body instanceof FormData;
    const r = await fetch(base + url, { method, headers: { ...(!isForm && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }) }, body: method === 'GET' ? undefined : isForm ? body : JSON.stringify(body ?? {}) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
}
// multipart upload helper: needs the cookie, so client() exposes it via a header trick
function uploader(c) {
  return async (caption, bytes, type = 'image/png', name = 'a.png') => {
    const fd = new FormData();
    if (caption !== null) fd.append('caption', caption);
    if (bytes) fd.append('image', new Blob([bytes], { type }), name);
    const r = await c('POST', '/api/posts', fd);
    return r;
  };
}
const reg = (c, n) => c('POST', '/api/auth/register', { username: n, email: n + '@x.com', password: 'Passw0rd1', confirm_password: 'Passw0rd1' });
const A = client(), B = client();
let postId, commentId, userA, userB;

test('registration, validation and no hash leak', async () => {
  const r = await reg(A, 'alice'); assert.equal(r.status, 201); userA = r.body.user.id;
  assert.ok(!JSON.stringify(r.body).includes('password'));
  assert.equal((await reg(B, 'bob')).status, 201); userB = (await B('GET', '/api/auth/me')).body.user.id;
  assert.equal((await client()('POST', '/api/auth/register', { username: 'c1', email: 'bad', password: 'Passw0rd1', confirm_password: 'Passw0rd1' })).status, 400);
  assert.equal((await client()('POST', '/api/auth/register', { username: 'c1', email: 'c@x.com', password: 'short', confirm_password: 'short' })).status, 400);
  assert.equal((await client()('POST', '/api/auth/register', { username: 'c1', email: 'c@x.com', password: 'Passw0rd1', confirm_password: 'Passw0rd2' })).status, 400);
});
test('duplicate username and email rejected', async () => {
  assert.equal((await reg(client(), 'ALICE')).status, 409);
  const r = await client()('POST', '/api/auth/register', { username: 'other', email: 'alice@x.com', password: 'Passw0rd1', confirm_password: 'Passw0rd1' });
  assert.equal(r.status, 409);
});
test('login good/bad, session cookie is HttpOnly, logout', async () => {
  const c = client();
  assert.equal((await c('POST', '/api/auth/login', { username: 'alice', password: 'wrong' })).status, 401);
  const ok = await c('POST', '/api/auth/login', { username: 'alice', password: 'Passw0rd1' });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await c('GET', '/api/auth/me')).status, 200);
  await c('POST', '/api/auth/logout');
  assert.equal((await c('GET', '/api/auth/me')).status, 401);
});
test('unauthorized access is blocked', async () => {
  const c = client();
  for (const [m, u] of [['GET', '/api/posts'], ['POST', '/api/posts'], ['GET', '/api/users/1'], ['POST', '/api/users/1/follow']])
    assert.equal((await c(m, u, {})).status, 401);
});
test('posts: upload image, validate, list, view, file is served', async () => {
  const up = uploader(A);
  assert.equal((await up('hi', null)).status, 400);                       // no file
  assert.equal((await up('', PNG)).status, 400);                          // no caption
  assert.equal((await up('hi', Buffer.from('not an image'), 'image/png')).status, 400); // fake image
  assert.equal((await up('hi', PNG, 'text/plain', 'a.txt')).status, 400); // wrong type
  assert.equal((await up('hi', Buffer.alloc(6 * 1024 * 1024, 1), 'image/png')).status, 413); // too big
  assert.equal(fs.readdirSync(uploadDir).length, 0);                      // rejected uploads leave no files
  const r = await up('first', PNG);
  assert.equal(r.status, 201); postId = r.body.post.id;
  assert.match(r.body.post.image_url, /^\/uploads\/[0-9a-f]{32}\.png$/);
  assert.equal((await B('GET', '/api/posts')).body.posts[0].id, postId);
  assert.equal((await B('GET', '/api/posts/' + postId)).body.post.caption, 'first');
  const img = await fetch(base + r.body.post.image_url);
  assert.equal(img.status, 200); assert.equal(Buffer.from(await img.arrayBuffer()).equals(PNG), true);
  global.imgUrl = r.body.post.image_url;
});
test('uploaded image survives a server restart (new app, same folder + db file)', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scarlet-r-')), 'r.db');
  let s1 = createApp(open(f), { uploadDir }).listen(0); await new Promise((r) => s1.once('listening', r));
  const b1 = 'http://127.0.0.1:' + s1.address().port; let cookie = '';
  const call = async (m, u, body) => { const r = await fetch(b1 + u, { method: m, headers: { ...(!(body instanceof FormData) && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }) }, body: body instanceof FormData ? body : body && JSON.stringify(body) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r; };
  const rg = await call('POST', '/api/auth/register', { username: 'rrr', email: 'rrr@x.com', password: 'Passw0rd1', confirm_password: 'Passw0rd1' });
  const fd = new FormData(); fd.append('caption', 'kept'); fd.append('image', new Blob([PNG], { type: 'image/png' }), 'k.png');
  assert.equal(rg.status, 201, JSON.stringify(await rg.json())); const pr = await (await call('POST', '/api/posts', fd)).json(); assert.ok(pr.post, JSON.stringify(pr)); const url = pr.post.image_url;
  await new Promise((r) => s1.close(r));
  const s2 = createApp(open(f), { uploadDir }).listen(0); await new Promise((r) => s2.once('listening', r));
  const img = await fetch('http://127.0.0.1:' + s2.address().port + url);
  assert.equal(img.status, 200); s2.close();
});
test('likes: like, duplicate prevented, unlike', async () => {
  let r = await B('POST', `/api/posts/${postId}/like`); assert.equal(r.status, 201); assert.equal(r.body.like_count, 1);
  r = await B('POST', `/api/posts/${postId}/like`); assert.equal(r.status, 409); assert.equal(r.body.like_count, 1);
  assert.equal((await B('GET', '/api/posts/' + postId)).body.post.liked, true);
  assert.equal((await A('GET', '/api/posts/' + postId)).body.post.liked, false);
  r = await B('DELETE', `/api/posts/${postId}/like`); assert.equal(r.body.like_count, 0);
});
test('comments: add, empty rejected, others cannot delete, owner can', async () => {
  assert.equal((await B('POST', `/api/posts/${postId}/comments`, { content: '  ' })).status, 400);
  const r = await B('POST', `/api/posts/${postId}/comments`, { content: 'nice' }); assert.equal(r.status, 201); commentId = r.body.comment.id;
  assert.equal((await B('GET', `/api/posts/${postId}/comments`)).body.comments[0].username, 'bob');
  assert.equal((await B('GET', '/api/posts/' + postId)).body.post.comment_count, 1);
  assert.equal((await A('DELETE', '/api/comments/' + commentId)).status, 403);
  assert.equal((await B('DELETE', '/api/comments/' + commentId)).status, 200);
});
test('follows: follow, duplicate, self, counts, lists, unfollow', async () => {
  assert.equal((await A('POST', `/api/users/${userA}/follow`)).status, 400);
  let r = await A('POST', `/api/users/${userB}/follow`); assert.equal(r.status, 201); assert.equal(r.body.follower_count, 1);
  assert.equal((await A('POST', `/api/users/${userB}/follow`)).status, 409);
  const ub = (await A('GET', '/api/users/' + userB)).body.user;
  assert.equal(ub.follower_count, 1); assert.equal(ub.is_following, true);
  assert.equal((await A('GET', '/api/users/' + userA)).body.user.following_count, 1);
  assert.equal((await A('GET', `/api/users/${userB}/followers`)).body.users[0].username, 'alice');
  assert.equal((await A('GET', `/api/users/${userA}/following`)).body.users[0].username, 'bob');
  assert.deepEqual((await A('GET', `/api/users/${userB}/follow-status`)).body, { is_following: true, follower_count: 1 });
  const ex = (await A('GET', '/api/users')).body.users; assert.ok(ex.length && ex.every((u) => u.id !== userA));
  assert.equal((await B('GET', '/api/users/' + userB)).body.user.following_count, 0);
  assert.equal((await A('GET', '/api/users/' + userA)).body.user.following_count, 1);
  assert.equal((await A('DELETE', `/api/users/${userB}/follow`)).body.follower_count, 0);
  assert.equal((await A('GET', '/api/users/' + userA)).body.user.following_count, 0);
  assert.equal((await client()('POST', `/api/users/${userB}/follow`)).status, 401);
});
test('profile: view, edit own, cannot edit others', async () => {
  const body = { display_name: 'Alice A', bio: 'hello', profile_picture: 'https://x.com/p.jpg' };
  assert.equal((await A('PUT', '/api/users/' + userA, body)).body.user.display_name, 'Alice A');
  assert.equal((await B('PUT', '/api/users/' + userA, body)).status, 403);
  const u = (await B('GET', '/api/users/' + userA)).body.user;
  assert.equal(u.post_count, 1); assert.equal(u.bio, 'hello');
  assert.equal((await A('GET', `/api/users/${userA}/posts`)).body.posts.length, 1);
});
test('delete post: others blocked, owner cascades comments + likes, file removed', async () => {
  await B('POST', `/api/posts/${postId}/like`); await B('POST', `/api/posts/${postId}/comments`, { content: 'x' });
  assert.equal((await B('DELETE', '/api/posts/' + postId)).status, 403);
  assert.equal((await A('DELETE', '/api/posts/' + postId)).status, 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await fetch(base + global.imgUrl)).status, 404);
  assert.equal((await A('GET', '/api/posts/' + postId)).status, 404);
  assert.equal((await A('GET', `/api/posts/${postId}/comments`)).status, 404);
});
test('SQL injection attempt is harmless', async () => {
  assert.equal((await client()('POST', '/api/auth/login', { username: "' OR 1=1 --", password: 'x' })).status, 401);
});
test('data persists after reopening the database file', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scarlet-')), 't.db');
  let db = open(f);
  db.prepare("INSERT INTO users (username,email,password_hash,display_name) VALUES ('p','p@x.com','h','p')").run();
  db.close(); db = open(f);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
  db.close();
});
