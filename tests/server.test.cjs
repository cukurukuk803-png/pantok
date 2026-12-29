const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'pantok-test-'));
process.env.PANTOK_DATA_DIR = temporary;
process.env.NODE_ENV = 'test';
const { createApp } = require('../dist/server/app');
const { writeJsonFile, readSessionFile } = require('../dist/server/cache');
let server, base, token, cookie;
async function request(route, method = 'GET', body, extra = {}) {
  return fetch(base + route, {
    method, headers: { 'User-Agent': 'Pantok-Test', ...(token ? { 'x-session': token } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });
}
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise((resolve) => server.close(resolve)); fs.rmSync(temporary, { recursive: true, force: true }); });

test('health exposes version and CSP without opening CORS to arbitrary origins', async () => {
  const response = await request('/api/health', 'GET', undefined, { Origin: 'https://untrusted.example' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).version, '3.0.0');
  assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});
test('API requires a handshake; session validation accepts only valid interests', async () => {
  assert.equal((await request('/api/categories')).status, 401);
  token = (await (await request('/api/handshake')).json()).token;
  assert.equal(typeof token, 'string');
  assert.equal((await request('/api/user/session')).status, 404);
  assert.equal((await request('/api/user/session', 'POST', { categories: ['gaming'] })).status, 400);
  const response = await request('/api/user/session', 'POST', { categories: ['gaming', 'cooking', 'travel'] });
  assert.equal(response.status, 200);
  cookie = response.headers.get('set-cookie').split(';')[0];
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
});
test('saved video metadata survives subsequent requests and is removed on unsave', async () => {
  const video = { video_id: '123456', title: 'A saved story', author: 'creator', cover: 'https://example.org/cover.jpg', video_url: 'javascript:alert(1)', play_count: 23, extra: 'discard me' };
  assert.equal((await request('/api/user/session/saved', 'POST', { video_id: video.video_id, saved: true, video })).status, 200);
  const session = await (await request('/api/user/session')).json();
  assert.deepEqual(session.saved_ids, ['123456']);
  assert.equal(session.saved_items[0].title, video.title);
  assert.equal(session.saved_items[0].video_url, undefined);
  assert.equal(session.saved_items[0].extra, undefined);
  assert.equal((await request('/api/user/session/saved', 'POST', { video_id: '123456', saved: false })).status, 200);
  const cleared = await (await request('/api/user/session')).json();
  assert.deepEqual(cleared.saved_ids, []);
  assert.deepEqual(cleared.saved_items, []);
});
test('save validation rejects malformed identifiers and booleans', async () => {
  assert.equal((await request('/api/user/session/saved', 'POST', { video_id: '../../private' })).status, 400);
  assert.equal((await request('/api/user/session/saved', 'POST', { video_id: '123', saved: 'false' })).status, 400);
});
test('malformed cookie is a missing session, not a server crash', async () => {
  assert.equal((await request('/api/user/session', 'GET', undefined, { Cookie: 'pantok_sid=%GG' })).status, 404);
});
test('history reset retains saved videos', async () => {
  await request('/api/user/session/saved', 'POST', { video_id: 'keep', saved: true, video: { video_id: 'keep', title: 'Keep me' } });
  await request('/api/events', 'POST', { events: [{ video_id: 'watched', tags: [], dwell_ms: 2000, liked: false, replays: 0, skipped: false }] });
  assert.equal((await request('/api/events/clear', 'POST', {})).status, 200);
  const session = await (await request('/api/user/session')).json();
  assert.equal(session.seen_count, 0);
  assert.deepEqual(session.saved_ids, ['keep']);
});
test('unknown API returns structured JSON', async () => {
  const response = await request('/api/does-not-exist');
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, 'not_found');
});
test('corrupted session files are rejected', () => {
  const id = '00000000-0000-4000-8000-000000000000';
  fs.writeFileSync(path.join(temporary, 'sessions', `${id}.json`), JSON.stringify({ session_id: id, categories: 'wrong' }));
  assert.equal(readSessionFile(id), null);
});
test('strict persistence reports errors instead of returning false success', () => {
  const blocker = path.join(temporary, 'not-a-directory');
  fs.writeFileSync(blocker, 'x');
  assert.throws(() => writeJsonFile(path.join(blocker, 'session.json'), { value: 1 }, true));
});
