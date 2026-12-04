// Tiny JSON-file leaderboard. Good enough for one night and one server.
const fs = require('fs');
const path = require('path');

const FILE = process.env.LEADERBOARD_FILE || path.join(__dirname, '..', 'data', 'leaderboard.json');
let entries = [];
try { entries = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { entries = []; }

function save() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(entries));
  } catch (e) { console.error('leaderboard save failed:', e.message); }
}

function add(entry) {
  if (entries.some((e) => e.sid === entry.sid)) return false;
  entries.push(entry);
  entries.sort((a, b) => b.score - a.score || a.secs - b.secs);
  entries = entries.slice(0, 200);
  save();
  return true;
}

const top = (n) => entries.slice(0, n).map(({ sid, ...e }) => e);

module.exports = { add, top };
