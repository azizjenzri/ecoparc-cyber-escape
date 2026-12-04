// Puzzle 1 — a deliberately vulnerable login, run against a throwaway
// in-memory SQLite (sql.js / WASM). Each request gets a fresh database,
// so whatever the player injects cannot touch anything real.
const initSqlJs = require('sql.js');
const { FLAGS } = require('./puzzles');

let SQL = null;
const ready = initSqlJs().then((s) => { SQL = s; });

const SEED = `
CREATE TABLE operators (id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT, note TEXT);
INSERT INTO operators VALUES
 (1, 'test', 'test', 'admin', '${FLAGS[0]}'),
 (2, 'n3m3sis', 'e3b0c44298fc1c149afbf4c8996fb924', 'operator', 'Penser à vider /tmp/.cache après chiffrement'),
 (3, 'drone07', '2c26b46b68ffc68ff99b453c1d304134', 'operator', 'Capture réseau archivée : capture_nuit.pcap');
CREATE TABLE loot (id INTEGER PRIMARY KEY, target TEXT, status TEXT);
INSERT INTO loot VALUES (1, 'lycee-lumieres.fr / inventaire.db', 'chiffré'), (2, 'cdi-backup.tar', 'exfiltré');
`;

const MAX_LEN = 160;

async function login(username, password) {
  await ready;
  username = String(username ?? '').slice(0, MAX_LEN);
  password = String(password ?? '').slice(0, MAX_LEN);

  // VULNERABLE ON PURPOSE: string concatenation instead of a prepared statement.
  const query = `SELECT username, role, note FROM operators WHERE username = '${username}' AND password = '${password}'`;

  const db = new SQL.Database();
  try {
    db.run(SEED);
    let stmt;
    try {
      stmt = db.prepare(query); // prepare() compiles only the first statement: no stacked queries.
    } catch (e) {
      return { ok: false, query, error: `SQLite error: ${e.message}` };
    }
    const rows = [];
    while (stmt.step() && rows.length < 10) rows.push(stmt.get().map((v) => (v === null ? 'NULL' : String(v))));
    stmt.free();
    if (rows.length === 0) return { ok: false, query, error: 'Identifiants invalides.' };
    const isAdmin = rows.some((r) => r[1] === 'admin' || r.includes(FLAGS[0]));
    return { ok: true, query, rows, user: rows[0][0], isAdmin };
  } finally {
    db.close();
  }
}

module.exports = { login, ready };
