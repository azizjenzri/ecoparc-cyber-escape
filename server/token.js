// Stateless, HMAC-signed game token. Survives server restarts as long as
// ESCAPE_SECRET stays the same, so a sleeping free-tier host never wipes progress.
const crypto = require('crypto');

const SECRET = process.env.ESCAPE_SECRET || 'ecoparc-dev-secret-change-me';

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function newState() {
  return {
    sid: crypto.randomBytes(9).toString('base64url'),
    t0: Date.now(),
    s: [false, false, false], // solved puzzles
    h: [0, 0, 0],             // hints used per puzzle
    done: null,               // completion timestamp
  };
}

function encode(state) {
  const data = b64url(JSON.stringify(state));
  return `${data}.${sign(data)}`;
}

function decode(token) {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const [data, mac] = token.split('.');
  if (!data || !mac) return null;
  const expected = sign(data);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const st = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!Array.isArray(st.s) || !Array.isArray(st.h)) return null;
    return st;
  } catch {
    return null;
  }
}

module.exports = { newState, encode, decode };
