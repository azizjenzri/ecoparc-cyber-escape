// End-to-end API test: plays the whole mission the way a player would.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');

process.env.LEADERBOARD_FILE = path.join(os.tmpdir(), `lb-${Date.now()}.json`);
const { server } = require('../server/index');
const { ready } = require('../server/sqli');

let base;
test.before(async () => {
  await ready;
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const call = async (method, url, token, body) => {
  const r = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json() };
};

const fromXor = (b64, key) => Buffer.from(b64, 'base64').map((b, i) => b ^ key.charCodeAt(i % key.length)).toString();

test('full mission playthrough', async () => {
  let { json: { token } } = await call('POST', '/api/escape/start');

  // Locked content is refused.
  assert.strictEqual((await call('GET', '/api/escape/p2/capture', token)).status, 403);
  assert.strictEqual((await call('GET', '/api/escape/p3/artifacts', token)).status, 403);

  // Puzzle 1: normal login fails, SQL injection works.
  const bad = await call('POST', '/api/escape/p1/login', token, { username: 'test', password: 'x' });
  assert.strictEqual(bad.json.ok, false);
  const plain = await call('POST', '/api/escape/p1/login', token, { username: 'test', password: 'test' });
  assert.strictEqual(plain.json.ok, true);
  assert.strictEqual(plain.json.isAdmin, true);
  const inj = await call('POST', '/api/escape/p1/login', token, { username: "test'--", password: 'x' });
  assert.strictEqual(inj.json.ok, true);
  const flag1 = inj.json.rows[0][2];
  assert.match(flag1, /^ECOPARC\{/);
  const taut = await call('POST', '/api/escape/p1/login', token, { username: "' OR '1'='1' --", password: '' });
  assert.ok(taut.json.rows.length >= 3);
  // Stacked queries are not executed.
  const stacked = await call('POST', '/api/escape/p1/login', token, { username: "x'; DROP TABLE operators; --", password: '' });
  assert.strictEqual(stacked.json.ok, false);

  assert.strictEqual((await call('POST', '/api/escape/submit', token, { puzzle: 0, answer: 'nope' })).json.correct, false);
  let r = await call('POST', '/api/escape/submit', token, { puzzle: 0, answer: ` ${flag1} ` });
  assert.strictEqual(r.json.correct, true); token = r.json.token;

  // Puzzle 2: rebuild the DNS tunnel.
  const cap = (await call('GET', '/api/escape/p2/capture', token)).json.packets;
  const chunks = cap
    .filter((p) => p.proto === 'DNS' && p.src === '10.0.4.23' && /^Standard query 0x\w+ A \d\d-/.test(p.info))
    .map((p) => p.info.split(' A ')[1].split('.')[0])
    .sort()
    .map((s) => s.slice(3));
  const message = Buffer.from(chunks.join(''), 'hex').toString();
  const flag2 = message.match(/ECOPARC\{[^}]+\}/)[0];
  const host = message.match(/host=([^|]+)/)[1];
  r = await call('POST', '/api/escape/submit', token, { puzzle: 1, answer: flag2 });
  assert.strictEqual(r.json.correct, true); token = r.json.token;

  // Puzzle 3: reverse the locker, derive the key, XOR-decrypt.
  const art = (await call('GET', '/api/escape/p3/artifacts', token)).json;
  const key = host.split('-').reverse().join('').toLowerCase();
  assert.strictEqual(key, '01ecoparcsrv');
  const flag3 = fromXor(art.ciphertext, key).split('=')[1];
  const hint = await call('POST', '/api/escape/hint', token, { puzzle: 2 });
  token = hint.json.token;
  assert.strictEqual(hint.json.state.hints[2], 1);
  r = await call('POST', '/api/escape/submit', token, { puzzle: 2, answer: flag3 });
  assert.strictEqual(r.json.correct, true); token = r.json.token;
  assert.ok(r.json.state.done);

  // The main app inventory is restored for this player only.
  assert.strictEqual((await call('GET', '/api/inventory')).json.restored, false);
  assert.strictEqual((await call('GET', '/api/inventory', token)).json.restored, true);

  // Leaderboard: once per run.
  assert.strictEqual((await call('POST', '/api/escape/leaderboard', token, { name: 'Team Phénix' })).status, 200);
  assert.strictEqual((await call('POST', '/api/escape/leaderboard', token, { name: 'again' })).status, 409);
});

test('tampered token is rejected', async () => {
  const { json: { token } } = await call('POST', '/api/escape/start');
  const [data, mac] = token.split('.');
  const st = JSON.parse(Buffer.from(data, 'base64url').toString());
  st.s = [true, true, true]; st.done = Date.now();
  const forged = `${Buffer.from(JSON.stringify(st)).toString('base64url')}.${mac}`;
  assert.strictEqual((await call('GET', '/api/escape/state', forged)).status, 401);
});
