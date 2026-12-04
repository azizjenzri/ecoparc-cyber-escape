// ÉcoParc server — zero-framework Node HTTP server.
// Serves the main app (public/) and the Cyber Escape API.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const T = require('./token');
const P = require('./puzzles');
const sqli = require('./sqli');
const store = require('./store');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..', 'public');
const DOCS = path.join(__dirname, '..', 'docs');
const VENDOR = {
  '/vendor/three.module.js': path.join(__dirname, '..', 'node_modules', 'three', 'build', 'three.module.js'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
};

// ---------- helpers ----------
function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10_000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function getState(req) {
  const h = req.headers.authorization || '';
  return T.decode(h.startsWith('Bearer ') ? h.slice(7) : '');
}

// Basic per-IP rate limit for answer/login attempts (brute force is not the point).
const hits = new Map();
function limited(req, max = 40) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const rec = hits.get(ip) || { n: 0, t: now };
  if (now - rec.t > 60_000) { rec.n = 0; rec.t = now; }
  rec.n++; hits.set(ip, rec);
  return rec.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.t > 120_000) hits.delete(k); }, 60_000).unref();

function score(st) {
  const end = st.done || Date.now();
  const secs = Math.floor((end - st.t0) / 1000);
  const hintsUsed = st.h.reduce((a, b) => a + b, 0);
  const solved = st.s.filter(Boolean).length;
  const raw = solved * 1000 - hintsUsed * P.HINT_COST - Math.floor(secs / 6);
  return { score: Math.max(solved ? 100 : 0, raw), secs, hintsUsed, solved };
}

function publicState(st) {
  const { solved: solvedCount, ...sc } = score(st);
  return { ...sc, solvedCount, solved: st.s, hints: st.h, startedAt: st.t0, done: st.done };
}

const puzzleIndex = (v) => (Number.isInteger(v) && v >= 0 && v <= 2 ? v : -1);

// ---------- inventory (main app data) ----------
const INVENTORY = [
  { id: 'EP-0142', model: 'Dell OptiPlex 7040', os: 'Linux Mint 22', state: 'Reconditionné', dest: 'Famille — 2nde B', co2: 156 },
  { id: 'EP-0143', model: 'Lenovo ThinkCentre M700', os: 'PrimTux 8', state: 'Reconditionné', dest: 'École Jules-Ferry', co2: 149 },
  { id: 'EP-0144', model: 'HP EliteBook 840 G3', os: 'Debian 13', state: 'En test', dest: 'Famille — 1ère STMG', co2: 172 },
  { id: 'EP-0145', model: 'Dell Latitude E7470', os: 'Linux Mint 22', state: 'Reconditionné', dest: 'Famille — Tle G2', co2: 168 },
  { id: 'EP-0146', model: 'Fujitsu Esprimo P757', os: 'Emmabuntüs 5', state: 'Pièces', dest: 'Stock pièces', co2: 61 },
  { id: 'EP-0147', model: 'Lenovo ThinkPad T470', os: 'Ubuntu 24.04', state: 'Reconditionné', dest: 'CDI — prêt', co2: 175 },
  { id: 'EP-0148', model: 'HP ProDesk 600 G2', os: 'Linux Mint 22', state: 'À diagnostiquer', dest: '—', co2: 0 },
  { id: 'EP-0149', model: 'Acer Veriton X4640G', os: 'PrimTux 8', state: 'Reconditionné', dest: 'École Langevin', co2: 151 },
  { id: 'EP-0150', model: 'Dell OptiPlex 3050', os: 'Debian 13', state: 'Reconditionné', dest: 'Association Solidarité 78', co2: 158 },
  { id: 'EP-0151', model: 'Lenovo ThinkPad X260', os: 'Linux Mint 22', state: 'En test', dest: 'Famille — 2nde D', co2: 160 },
];
function scramble(s) {
  return crypto.createHash('md5').update(String(s)).digest('base64').slice(0, Math.max(6, String(s).length)).replace(/[+/=]/g, '▓');
}

// ---------- API ----------
async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  if (route === 'GET /api/health') return send(res, 200, { ok: true });

  if (route === 'GET /api/inventory') {
    const st = T.decode(url.searchParams.get('t') || '') || getState(req);
    const restored = !!(st && st.done);
    const items = restored ? INVENTORY : INVENTORY.map((r) => ({
      id: r.id, model: scramble(r.model), os: scramble(r.os), state: '🔒 chiffré', dest: scramble(r.dest), co2: null,
    }));
    return send(res, 200, { restored, items });
  }

  if (route === 'POST /api/escape/start') {
    return send(res, 200, { token: T.encode(T.newState()) });
  }

  if (route === 'GET /api/escape/leaderboard') return send(res, 200, { top: store.top(10) });

  // Everything below needs a valid game token.
  const st = getState(req);
  if (!st) return send(res, 401, { error: 'Session de jeu invalide ou expirée. Relance la mission.' });

  if (route === 'GET /api/escape/state') return send(res, 200, publicState(st));

  if (route === 'POST /api/escape/p1/login') {
    if (limited(req, 60)) return send(res, 429, { error: 'Trop de tentatives, respire une minute.' });
    const body = await readJson(req);
    const r = await sqli.login(body.username, body.password);
    return send(res, 200, r);
  }

  if (route === 'GET /api/escape/p2/capture') {
    if (!st.s[0]) return send(res, 403, { error: 'Accès refusé : trouve d’abord le flag du panneau Goliath.' });
    return send(res, 200, { file: 'capture_nuit.pcap', packets: P.CAPTURE });
  }

  if (route === 'GET /api/escape/p3/artifacts') {
    if (!st.s[1]) return send(res, 403, { error: 'Accès refusé : analyse d’abord la capture réseau.' });
    return send(res, 200, { locker: P.LOCKER_SOURCE, ciphertext: P.MASTER_CIPHERTEXT });
  }

  if (route === 'POST /api/escape/submit') {
    if (limited(req)) return send(res, 429, { error: 'Trop de tentatives, respire une minute.' });
    const body = await readJson(req);
    const i = puzzleIndex(body.puzzle);
    if (i < 0) return send(res, 400, { error: 'Énigme inconnue.' });
    if (i > 0 && !st.s[i - 1]) return send(res, 403, { error: 'Énigme encore verrouillée.' });
    if (st.s[i]) return send(res, 200, { correct: true, token: T.encode(st), state: publicState(st) });
    const correct = P.checkFlag(i, body.answer);
    if (correct) {
      st.s[i] = true;
      if (st.s.every(Boolean)) st.done = Date.now();
    }
    return send(res, 200, { correct, token: T.encode(st), state: publicState(st) });
  }

  if (route === 'POST /api/escape/hint') {
    const body = await readJson(req);
    const i = puzzleIndex(body.puzzle);
    if (i < 0) return send(res, 400, { error: 'Énigme inconnue.' });
    const already = st.h[i];
    const level = Number.isInteger(body.level) ? body.level : already; // re-read a bought hint for free
    if (level < already) return send(res, 200, { hint: P.HINTS[i][level], level, token: T.encode(st), state: publicState(st) });
    if (already >= P.HINTS[i].length) return send(res, 200, { hint: null, level: already, token: T.encode(st), state: publicState(st) });
    const hint = P.HINTS[i][already];
    if (!st.done) st.h[i] = already + 1;
    return send(res, 200, { hint, level: already, token: T.encode(st), state: publicState(st) });
  }

  if (route === 'POST /api/escape/leaderboard') {
    if (!st.done) return send(res, 403, { error: 'Termine la mission pour entrer au classement.' });
    const body = await readJson(req);
    const name = String(body.name || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 20);
    if (name.length < 2) return send(res, 400, { error: 'Pseudo : 2 à 20 caractères.' });
    const sc = score(st);
    const ok = store.add({ sid: st.sid, name, score: sc.score, secs: sc.secs, hints: sc.hintsUsed, at: st.done });
    if (!ok) return send(res, 409, { error: 'Ce run est déjà au classement.' });
    return send(res, 200, { top: store.top(10) });
  }

  return send(res, 404, { error: 'Route inconnue.' });
}

// ---------- static ----------
function serveStatic(req, res, url) {
  if (VENDOR[url.pathname]) {
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'public, max-age=86400' });
    return fs.createReadStream(VENDOR[url.pathname]).pipe(res);
  }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }
  // The documentation (with full solutions) is served from /docs for the jury.
  if (rel === '/docs') { res.writeHead(301, { Location: '/docs/' }); return res.end(); }
  const base = rel.startsWith('/docs/') ? DOCS : ROOT;
  if (base === DOCS) { rel = rel.slice('/docs'.length); if (rel.endsWith('/')) rel += 'index.html'; }
  else if (rel === '/' || !path.extname(rel)) rel = '/index.html'; // SPA fallback
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Erreur interne.' });
  }
});

if (require.main === module) {
  sqli.ready.then(() => server.listen(PORT, () => console.log(`ÉcoParc en ligne sur http://localhost:${PORT}`)));
}

module.exports = { server };
