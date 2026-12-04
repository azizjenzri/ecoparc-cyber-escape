// Cyber Escape Challenge — « Opération Phénix ».
// Briefing → 3D hub (3 racks) → 3 puzzles in a drawer → victory + leaderboard.
import * as game from './game.js';
import { $, esc, h, reducedMotion } from './util.js';
import { runRecipe, OPS } from './toolbox.js';

const PUZZLES = [
  { icon: '🌐', cat: 'Web Security', title: 'Le panneau Goliath', label: 'RACK 01 · WEB', desc: 'Entrer dans le panneau laissé par les attaquants.' },
  { icon: '📡', cat: 'Network · Forensics', title: 'La capture de la nuit', label: 'RACK 02 · RÉSEAU', desc: 'Trouver par où les données sont sorties.' },
  { icon: '🧬', cat: 'Reverse · Crypto', title: 'Le cœur de Goliath', label: 'RACK 03 · NOYAU', desc: 'Lire leur script et retrouver la clé.' },
];

let root = null;
let scene = null;
let timer = 0;
let unsub = null;
let drawerOpen = -1;
let toolboxEl = null;
let recipe = [{ op: 'fromB64' }];
let lastKeyHandler = null;

const st = () => game.getState();
const statusOf = (i, s = st()) => (s.solved[i] ? 'done' : i === 0 || s.solved[i - 1] ? 'open' : 'locked');
const mmss = (secs) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
const liveSecs = (s) => Math.floor(((s.done || Date.now()) - s.startedAt) / 1000);
const liveScore = (s) => {
  const solved = s.solved.filter(Boolean).length;
  const hints = s.hints.reduce((a, b) => a + b, 0);
  return Math.max(solved ? 100 : 0, solved * 1000 - hints * 150 - Math.floor(liveSecs(s) / 6));
};

export function renderEscape(main) {
  leaveEscape();
  painted = null;
  root = main;
  unsub = game.onChange(() => { if (root) paint(); });
  paint();
}

export function leaveEscape() {
  clearInterval(timer); timer = 0;
  if (scene) { scene.dispose(); scene = null; }
  if (unsub) { unsub(); unsub = null; }
  closeDrawer();
  if (toolboxEl) { toolboxEl.remove(); toolboxEl = null; }
  if (lastKeyHandler) { document.removeEventListener('keydown', lastKeyHandler); lastKeyHandler = null; }
  root = null;
}

let painted = null; // 'brief' | 'hub' | 'win'
function paint() {
  const s = st();
  const mode = !s ? 'brief' : s.done ? 'win' : 'hub';
  if (mode === painted && root.firstElementChild) { updateHub(); return; }
  painted = mode;
  if (scene) { scene.dispose(); scene = null; }
  clearInterval(timer);
  if (mode === 'brief') briefing();
  else if (mode === 'hub') hub();
  else victory();
}

// ---------------- briefing ----------------
function briefing() {
  root.replaceChildren(h(`
    <section class="escape briefing">
      <div>
        <div class="eyebrow">● Alerte CERT · 04/12/2026 · 02:47</div>
        <h1>Opération Phénix</h1>
        <p class="lead">Il est 2 h 47. Le serveur <span class="mono">SRV-ECOPARC-01</span> vient d'être chiffré par un rançongiciel qui signe <strong style="color:#fff">GOLIATH</strong>. C'est lui qui tient la liste des 214 PC qu'on remet aux familles <strong style="color:#fff">demain à 8 h</strong>. On ne paiera pas. On va plutôt suivre leurs traces.</p>
        <p class="lead">Tu es d'astreinte cette nuit. Trois racks sont touchés, chacun cache un flag au format <span class="mono" style="color:var(--x-accent)">ECOPARC{...}</span>. Trouve-le pour passer au rack suivant. Tout se fait dans le navigateur, la boîte à outils est là si tu dois décoder quelque chose.</p>
        <div class="cats"><span class="cat">Web Security</span><span class="cat">Network Security</span><span class="cat">Digital Forensics</span><span class="cat">Reverse Engineering</span><span class="cat">Cryptography</span></div>
        <button class="x-btn" id="go">▶ Je m'en occupe</button>
        <p class="lead" style="margin-top:14px;font-size:14px">1000 points par rack. Un indice coûte 150 points, et tu perds 1 point toutes les 6 secondes. Le chrono part quand tu cliques.</p>
      </div>
      <pre class="typed" id="typed" aria-label="Journal système"></pre>
    </section>`));
  $('#go').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await game.start(); } catch (err) { e.target.disabled = false; alert(err.message); }
  });
  const lines = [
    '$ journalctl -u ecoparc --since "02:00"',
    '02:13:04 nginx: POST /goliath-panel/login 302',
    '02:13:11 named: query TXT cmd.x.goliath-cdn.net',
    '02:13:29 named: query A 00-686f73743d5352562d45434f50415243.x.goliath-cdn.net',
    '02:13:50 named: query A 01-…x.goliath-cdn.net',
    '<r>02:16:40 kernel: 18 342 fichiers renommés en *.goliath</r>',
    '<r>02:16:41 ecoparc: inventaire.db illisible</r>',
    '',
    '> LIRE_MOI_GOLIATH.txt',
    '<r>  "Vos données nous appartiennent. Vous ne',
    '   trouverez jamais la clé." — G.</r>',
    '',
    '$ _',
  ];
  const pre = $('#typed');
  const html = lines.map((l) => esc(l).replace(/&lt;r&gt;/g, '<span class="r">').replace(/&lt;\/r&gt;/g, '</span>')).join('\n');
  if (reducedMotion()) { pre.innerHTML = html; return; }
  let n = 0;
  const plain = lines.join('\n').replace(/<\/?r>/g, '');
  const tick = setInterval(() => {
    if (!pre.isConnected) return clearInterval(tick);
    n += 3;
    if (n >= plain.length) { pre.innerHTML = html; clearInterval(tick); return; }
    pre.textContent = plain.slice(0, n);
  }, 16);
}

// ---------------- hub ----------------
function hudHtml() {
  return `
    <div class="hud">
      <div class="hud-stats">
        <span class="chip">⏱ <b id="hud-time">00:00</b></span>
        <span class="chip">◆ Score <b id="hud-score">0</b></span>
        <span class="chip">✓ <b id="hud-solved">0</b>/3 racks</span>
        <span class="chip">💡 <b id="hud-hints">0</b> indice(s)</span>
      </div>
      <div class="hud-actions">
        <button class="x-btn ghost small" id="tb-toggle" aria-expanded="false">🧰 Boîte à outils</button>
        <button class="x-btn ghost small" id="restart">↺ Recommencer</button>
      </div>
    </div>`;
}

function bindHud() {
  $('#tb-toggle', root).addEventListener('click', toggleToolbox);
  $('#restart', root).addEventListener('click', async () => {
    if (!confirm('Tout recommencer ? Tu perds ta progression.')) return;
    await game.start();
  });
  const tickHud = () => {
    const s = st(); if (!s || !root) return;
    const t = $('#hud-time', root); if (!t) return;
    t.textContent = mmss(liveSecs(s));
    $('#hud-score', root).textContent = liveScore(s);
    $('#hud-solved', root).textContent = s.solved.filter(Boolean).length;
    $('#hud-hints', root).textContent = s.hints.reduce((a, b) => a + b, 0);
  };
  tickHud();
  timer = setInterval(tickHud, 1000);
}

function missionCards() {
  const s = st();
  return PUZZLES.map((p, i) => {
    const status = statusOf(i, s);
    return `<button class="mission" data-i="${i}" ${status === 'locked' ? 'disabled' : ''} aria-label="${p.title}, ${status === 'done' ? 'résolue' : status === 'open' ? 'à résoudre' : 'verrouillée'}">
      <span class="ic" aria-hidden="true">${status === 'locked' ? '🔒' : p.icon}</span>
      <span><span class="t">${i + 1}. ${p.title}</span><br><span class="d">${p.cat} — ${p.desc}</span></span>
      <span class="st ${status}">${status === 'done' ? 'RESTAURÉ' : status === 'open' ? 'COMPROMIS' : 'VERROUILLÉ'}</span>
    </button>`;
  }).join('');
}

function hub() {
  root.replaceChildren(h(`
    <section class="escape">
      ${hudHtml()}
      <div class="hub">
        <div class="scene" id="scene"><div class="scene-label"></div><div class="scene-tip">Salle serveurs · clique sur un rack</div></div>
        <div class="missions" id="missions">
          ${missionCards()}
          <div class="x-panel" style="font-size:14px;color:var(--x-dim)">
            <strong style="color:#fff">Le but :</strong> récupérer la clé de GOLIATH avant 8 h pour rendre l'inventaire lisible. Clique sur un rack ou sur une carte pour commencer.
          </div>
        </div>
      </div>
    </section>`));
  bindHud();
  $('#missions', root).addEventListener('click', (e) => {
    const b = e.target.closest('.mission'); if (b && !b.disabled) openDrawer(+b.dataset.i);
  });
  mountScene();
}

async function mountScene() {
  const box = $('#scene', root);
  if (!box) return;
  try {
    const { createScene } = await import('./scene3d.js');
    if (!box.isConnected) return;
    scene = createScene(box, {
      labels: PUZZLES.map((p) => p.label),
      onPick: (i) => { if (statusOf(i) !== 'locked') openDrawer(i); },
    });
  } catch (e) { console.warn('3D indisponible', e); }
  if (!scene) { box.style.minHeight = '120px'; $('.scene-tip', box).textContent = '3D indisponible sur cet appareil — utilise les cartes.'; return; }
  updateHub();
}

function updateHub() {
  const s = st(); if (!s || !root) return;
  if (scene) { scene.setStates(PUZZLES.map((_, i) => statusOf(i, s))); scene.setDone(!!s.done); }
  const m = $('#missions', root);
  if (m) {
    const extra = m.querySelector('.x-panel');
    m.innerHTML = missionCards();
    if (extra) m.append(extra);
  }
}

// ---------------- drawer ----------------
function closeDrawer() {
  const d = document.querySelector('.drawer-back');
  if (d) d.remove();
  drawerOpen = -1;
}

function openDrawer(i) {
  closeDrawer();
  drawerOpen = i;
  const p = PUZZLES[i];
  const back = document.createElement('div');
  back.className = 'drawer-back escape';
  back.innerHTML = `
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="dw-title">
      <div class="drawer-head">
        <div><div class="eyebrow" style="color:var(--x-accent)">${p.label} · ${p.cat}</div><h2 id="dw-title">${p.icon} ${p.title}</h2></div>
        <div style="display:flex;gap:8px"><button class="x-btn ghost small" data-act="tb">🧰 Outils</button><button class="x-btn ghost small" data-act="close" aria-label="Fermer">✕ Fermer</button></div>
      </div>
      <div id="dw-body" class="section-gap"><p class="story">Chargement…</p></div>
      <div class="x-panel" style="margin-top:16px">
        <label for="flag-in"><strong style="color:#fff">Soumettre le flag</strong></label>
        <form class="flagbox" id="flag-form">
          <input class="x-input" id="flag-in" placeholder="ECOPARC{...}" autocomplete="off" spellcheck="false" ${st().solved[i] ? 'disabled value="✓ déjà validé"' : ''}>
          <button class="x-btn" ${st().solved[i] ? 'disabled' : ''}>Valider</button>
        </form>
        <div class="feedback" id="flag-fb" role="status" aria-live="polite"></div>
        <div class="hints"><button class="x-btn ghost small" id="hint-btn">💡 Indice (−150 pts)</button><ol id="hint-list"></ol></div>
      </div>
    </div>`;
  document.body.append(back);
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-act="close"]')) closeDrawer();
    if (e.target.closest('[data-act="tb"]')) toggleToolbox(true);
  });
  lastKeyHandler && document.removeEventListener('keydown', lastKeyHandler);
  lastKeyHandler = (e) => { if (e.key === 'Escape') { if (toolboxEl) toggleToolbox(false); else closeDrawer(); } };
  document.addEventListener('keydown', lastKeyHandler);

  // flag
  $('#flag-form', back).addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#flag-in', back); const fb = $('#flag-fb', back);
    const v = inp.value.trim(); if (!v) return;
    try {
      const r = await game.submit(i, v);
      if (r.correct) {
        fb.className = 'feedback ok';
        fb.textContent = i < 2 ? `✓ Bien vu. ${PUZZLES[i].label} est réparé, « ${PUZZLES[i + 1].title} » est ouvert.` : '✓ C’est la bonne clé. On déchiffre…';
        toast(i < 2 ? `${PUZZLES[i].label} restauré ✓` : 'Serveur récupéré ✓');
        inp.disabled = true;
        setTimeout(() => { if (drawerOpen === i) closeDrawer(); }, 1400);
      } else {
        fb.className = 'feedback bad'; fb.textContent = '✗ Ce n’est pas ça. Vérifie les majuscules et les accolades.';
        inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake');
      }
    } catch (err) { fb.className = 'feedback bad'; fb.textContent = err.message; }
  });

  // hints
  const list = $('#hint-list', back);
  const hintBtn = $('#hint-btn', back);
  const showHint = (txt) => { const li = document.createElement('li'); li.textContent = txt; list.append(li); };
  const syncHintBtn = () => { const used = st().hints[i]; hintBtn.disabled = used >= 3; hintBtn.textContent = used >= 3 ? '💡 Plus d’indice' : `💡 Indice ${used + 1}/3 (−150 pts)`; };
  (async () => { for (let l = 0; l < st().hints[i]; l++) { try { showHint((await game.hint(i, l)).hint); } catch { /* ignore */ } } syncHintBtn(); })();
  hintBtn.addEventListener('click', async () => {
    if (!st().done && !confirm('Un indice coûte 150 points. On y va ?')) return;
    try { const r = await game.hint(i); if (r.hint) showHint(r.hint); syncHintBtn(); } catch (err) { showHint(err.message); }
  });

  const body = $('#dw-body', back);
  [puzzleWeb, puzzleNet, puzzleCore][i](body);
  setTimeout(() => back.querySelector('input:not([disabled]), button')?.focus(), 50);
}

// ---------------- puzzle 1 : web ----------------
// Highlight like SQLite parses it: strings, keywords, and a `--` comment
// (outside quotes) that swallows the rest — so the player SEES the injection work.
function hlSql(q) {
  let out = ''; let i = 0;
  const kw = (s) => esc(s).replace(/\b(SELECT|FROM|WHERE|AND|OR|UNION|NULL|ORDER|BY|LIMIT)\b/gi, '<span class="k">$1</span>');
  while (i < q.length) {
    if (q[i] === "'") {
      let j = i + 1;
      while (j < q.length && !(q[j] === "'" && q[j + 1] !== "'")) j += q[j] === "'" ? 2 : 1;
      out += `<span class="s">${esc(q.slice(i, j + 1))}</span>`; i = j + 1;
    } else if (q.startsWith('--', i)) {
      out += `<span class="c">${esc(q.slice(i))}</span>`; break;
    } else {
      let j = i; while (j < q.length && q[j] !== "'" && !q.startsWith('--', j)) j++;
      out += kw(q.slice(i, j)); i = j;
    }
  }
  return out;
}

function puzzleWeb(body) {
  body.innerHTML = `
    <p class="story">Les logs montrent une connexion depuis <span class="mono">185.66.13.37</span> sur <span class="mono">/goliath-panel/login</span>. Les attaquants ont laissé leur <strong>panneau de contrôle</strong> sur notre propre serveur, et il n'a pas l'air bien solide. Entre dedans : le premier flag est dans la note de l'admin.</p>
    <div class="browser">
      <div class="browser-bar"><span class="dots"><i></i><i></i><i></i></span><span class="url"><span class="warn">⚠ Non sécurisé</span> http://srv-ecoparc-01.lycee.local/goliath-panel/login</span></div>
      <div class="panel-login">
        <form class="login-card" id="p1-form" autocomplete="off">
          <h3>☠ GOLIATH PANEL</h3>
          <label>Opérateur <input class="x-input" name="u" spellcheck="false"></label>
          <label>Mot de passe <input class="x-input" name="p" type="text" spellcheck="false"></label>
          <button class="x-btn" style="justify-content:center;background:var(--x-red);color:#fff">Connexion</button>
        </form>
      </div>
    </div>
    <div class="debug" id="p1-debug"><span class="lbl">[DEBUG]</span> <span class="c">en attente d'une tentative de connexion…</span></div>
    <div id="p1-result"></div>`;
  $('#p1-form', body).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const out = $('#p1-result', body); const dbg = $('#p1-debug', body);
    try {
      const r = await game.login(f.get('u'), f.get('p'));
      dbg.innerHTML = `<span class="lbl">[DEBUG] query =</span> ${hlSql(r.query)}${r.error ? `<br><span class="lbl">[DEBUG] →</span> <span style="color:var(--x-red)">${esc(r.error)}</span>` : ''}`;
      if (!r.ok) { out.innerHTML = ''; return; }
      out.innerHTML = `
        <div class="x-panel">
          <p style="margin-top:0;color:var(--x-green)" class="mono">✓ Session ouverte : ${esc(r.user)} ${r.isAdmin ? '(admin)' : '(opérateur — accès limité)'}</p>
          <div style="overflow-x:auto"><table class="rows"><thead><tr><th>username</th><th>role</th><th>note</th></tr></thead>
          <tbody>${r.rows.map((row) => `<tr>${row.map((c) => `<td class="${/ECOPARC\{/.test(c) ? 'flag' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          ${r.isAdmin ? '' : '<p class="story" style="font-size:14px">Tu es entré, mais pas avec le bon compte. C’est le compte <span class="mono">test</span> qui a la note.</p>'}
        </div>`;
    } catch (err) { out.innerHTML = `<p class="feedback bad">${esc(err.message)}</p>`; }
  });
}

// ---------------- puzzle 2 : network ----------------
function matchFilter(p, expr) {
  expr = expr.trim();
  if (!expr) return true;
  return expr.split(/\s*(?:&&|\band\b)\s*/i).every((term) => {
    let neg = false;
    if (term.startsWith('!')) { neg = true; term = term.slice(1).trim(); }
    let ok;
    const m = term.match(/^ip\.(addr|src|dst)\s*==\s*([\d.]+)$/i);
    const c = term.match(/^(?:frame\s+|dns\.qry\.name\s+)?contains\s+"?([^"]+)"?$/i);
    const proto = term.toLowerCase();
    if (m) ok = m[1] === 'addr' ? p.src === m[2] || p.dst === m[2] : p[m[1]] === m[2];
    else if (c) ok = (p.info + p.payload).toLowerCase().includes(c[1].toLowerCase());
    else if (['dns', 'http', 'tls', 'arp', 'ntp'].includes(proto)) ok = p.proto.toLowerCase() === proto;
    else if (proto === 'tcp') ok = ['HTTP', 'TLS'].includes(p.proto);
    else if (proto === 'udp') ok = ['DNS', 'NTP'].includes(p.proto);
    else ok = `${p.src} ${p.dst} ${p.proto} ${p.info}`.toLowerCase().includes(proto);
    return neg ? !ok : ok;
  });
}

function hexdump(str) {
  const bytes = new TextEncoder().encode(str);
  if (!bytes.length) return '<pre>(pas de charge utile)</pre>';
  let out = '';
  for (let o = 0; o < bytes.length; o += 16) {
    const chunk = [...bytes.slice(o, o + 16)];
    const hex = chunk.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47, ' ');
    const asc = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    out += `${o.toString(16).padStart(4, '0')}  ${hex}  <span class="a">${esc(asc)}</span>\n`;
  }
  return `<pre>${out}</pre>`;
}

async function puzzleNet(body) {
  body.innerHTML = `
    <p class="story">Dans le panneau, tu trouves <span class="mono">capture_nuit.pcap</span>. Le switch de la salle serveurs a tout enregistré entre 02:13 et 02:16. Avant de chiffrer, GOLIATH a fait sortir des données, et il fallait bien qu'elles passent par le réseau. Retrouve-les. Le flag est dedans, avec un détail qui te servira juste après.</p>
    <div class="pcap">
      <div class="pcap-filter"><span class="mono" style="color:var(--x-dim)">Filtre</span>
        <input class="x-input" id="pf" placeholder='ex : dns · http · ip.src==10.0.4.23 · contains "goliath" · dns && !ip.src==10.0.4.51' spellcheck="false">
        <span class="chip" id="pcount"></span></div>
      <div class="pcap-list"><table><thead><tr><th>N°</th><th>Temps</th><th>Source</th><th>Destination</th><th>Proto</th><th>Long.</th><th>Info</th></tr></thead><tbody id="ptb"></tbody></table></div>
      <div class="pcap-detail"><div class="tree" id="ptree">Sélectionne un paquet.</div><div class="hex" id="phex"></div></div>
      <label class="tb-label" for="notes">Bloc-notes d'analyste (reste dans ton navigateur)</label>
      <textarea class="x-textarea notes" id="notes" placeholder="Colle ici ce que tu trouves…"></textarea>
    </div>`;
  let packets = [];
  try { packets = (await game.capture()).packets; } catch (e) { body.innerHTML = `<p class="feedback bad">${esc(e.message)}</p>`; return; }
  const tb = $('#ptb', body);
  let sel = null;
  const draw = () => {
    const expr = $('#pf', body).value;
    const rows = packets.filter((p) => matchFilter(p, expr));
    $('#pcount', body).textContent = `${rows.length}/${packets.length}`;
    tb.innerHTML = rows.map((p) => `<tr class="p-${p.proto} ${sel === p.no ? 'sel' : ''}" data-no="${p.no}" tabindex="0"><td>${p.no}</td><td>${p.time}</td><td>${p.src}</td><td>${p.dst}</td><td>${p.proto}</td><td>${p.len}</td><td>${esc(p.info)}</td></tr>`).join('');
  };
  const show = (no) => {
    sel = no; const p = packets[no - 1];
    tb.querySelectorAll('tr').forEach((r) => r.classList.toggle('sel', +r.dataset.no === no));
    $('#ptree', body).innerHTML = p.layers.map(([name, fields], k) => `<details ${k >= p.layers.length - 1 ? 'open' : ''}><summary>${esc(name)}</summary>${fields.map(([a, b]) => `<div class="f"><span>${esc(a)}:</span> ${esc(b)}</div>`).join('')}</details>`).join('');
    $('#phex', body).innerHTML = hexdump(p.payload);
  };
  tb.addEventListener('click', (e) => { const r = e.target.closest('tr'); if (r) show(+r.dataset.no); });
  tb.addEventListener('keydown', (e) => { const r = e.target.closest('tr'); if (r && e.key === 'Enter') show(+r.dataset.no); });
  $('#pf', body).addEventListener('input', draw);
  const notes = $('#notes', body);
  try { notes.value = localStorage.getItem('ecoparc.notes') || ''; } catch { /* */ }
  notes.addEventListener('input', () => { try { localStorage.setItem('ecoparc.notes', notes.value); } catch { /* */ } });
  draw();
}

// ---------------- puzzle 3 : reverse + crypto ----------------
function hlJs(src) {
  return esc(src).split('\n').map((line) => {
    if (/^\s*(\/\*|\/\/)/.test(line)) return `<span class="cm">${line}</span>`;
    return line
      .replace(/(&#39;.*?&#39;)/g, '<span class="st2">$1</span>')
      .replace(/\b(var|function|for|return)\b/g, '<span class="kw">$1</span>');
  }).join('\n');
}

async function puzzleCore(body) {
  body.innerHTML = `<p class="story">Chargement des artefacts…</p>`;
  let art;
  try { art = await game.artifacts(); } catch (e) { body.innerHTML = `<p class="feedback bad">${esc(e.message)}</p>`; return; }
  body.innerHTML = `
    <p class="story">Dans <span class="mono">/tmp/.cache/</span>, il reste le script du rançongiciel, volontairement illisible, et <span class="mono">master.enc</span>, la clé maîtresse chiffrée. Bonne nouvelle : le script montre comment il fabrique sa clé, et il se sert d'une info que tu as déjà croisée. Lis le script, refais la clé, et déchiffre <span class="mono">master.enc</span>.</p>
    <h3 style="margin:0">goliath_locker.js</h3>
    <div class="code">${hlJs(art.locker)}</div>
    <h3 style="margin:0">master.enc <button class="x-btn ghost small" id="cp">Copier</button> <button class="x-btn ghost small" id="send">→ Boîte à outils</button></h3>
    <div class="cipher" id="ct">${esc(art.ciphertext)}</div>`;
  $('#cp', body).addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(art.ciphertext); e.target.textContent = 'Copié ✓'; } catch { e.target.textContent = 'Sélectionne le texte'; } });
  $('#send', body).addEventListener('click', () => { toggleToolbox(true); $('#tb-in').value = art.ciphertext; recipe = [{ op: 'fromB64' }]; drawToolbox(); });
}

// ---------------- toolbox ----------------
function toggleToolbox(force) {
  const want = typeof force === 'boolean' ? force : !toolboxEl;
  const btn = root && $('#tb-toggle', root);
  if (!want) { toolboxEl?.remove(); toolboxEl = null; btn?.setAttribute('aria-expanded', 'false'); return; }
  btn?.setAttribute('aria-expanded', 'true');
  if (toolboxEl) return;
  toolboxEl = document.createElement('aside');
  toolboxEl.className = 'toolbox';
  toolboxEl.setAttribute('aria-label', 'Boîte à outils');
  toolboxEl.innerHTML = `
    <div class="row"><h3>🧰 Boîte à outils</h3><button class="x-btn ghost small" data-x>✕</button></div>
    <label class="tb-label" for="tb-in">Entrée</label>
    <textarea class="x-textarea" id="tb-in" spellcheck="false" placeholder="Colle du texte, de l'hex, du base64…"></textarea>
    <span class="tb-label">Ajouter une opération</span>
    <div class="ops">${Object.entries(OPS).map(([k, o]) => `<button class="x-btn ghost small" data-op="${k}">${o.label}</button>`).join('')}</div>
    <span class="tb-label">Recette (appliquée de haut en bas)</span>
    <ol class="recipe" id="tb-recipe"></ol>
    <span class="tb-label">Sortie</span>
    <div class="tb-out" id="tb-out" aria-live="polite"></div>
    <div style="display:flex;gap:6px;margin-top:8px"><button class="x-btn ghost small" data-copy>Copier la sortie</button><button class="x-btn ghost small" data-chain>Sortie → entrée</button><button class="x-btn ghost small" data-clear>Vider</button></div>`;
  document.body.append(toolboxEl);
  toolboxEl.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-x]')) return toggleToolbox(false);
    if (t.dataset.op) { recipe.push({ op: t.dataset.op, key: '' }); drawToolbox(); }
    if (t.dataset.rm != null) { recipe.splice(+t.dataset.rm, 1); drawToolbox(); }
    if (t.closest('[data-copy]')) navigator.clipboard?.writeText($('#tb-out').textContent).catch(() => {});
    if (t.closest('[data-chain]')) { $('#tb-in').value = $('#tb-out').textContent; recipe = []; drawToolbox(); }
    if (t.closest('[data-clear]')) { $('#tb-in').value = ''; recipe = []; drawToolbox(); }
  });
  toolboxEl.addEventListener('input', (e) => {
    if (e.target.dataset.key != null) recipe[+e.target.dataset.key].key = e.target.value;
    compute();
  });
  drawToolbox();
  $('#tb-in').focus();
}

function drawToolbox() {
  if (!toolboxEl) return;
  $('#tb-recipe').innerHTML = recipe.length ? recipe.map((r, i) => `<li><span>${i + 1}. ${OPS[r.op].label}</span>${OPS[r.op].needsKey ? `<input class="x-input" data-key="${i}" placeholder="clé (texte)" value="${esc(r.key || '')}" aria-label="Clé XOR">` : ''}<button class="x-btn ghost small" data-rm="${i}" aria-label="Retirer">✕</button></li>`).join('') : '<li><span style="color:var(--x-dim)">aucune — la sortie = l’entrée</span></li>';
  compute();
}

function compute() {
  if (!toolboxEl) return;
  const out = $('#tb-out');
  const r = runRecipe($('#tb-in').value, recipe);
  out.style.color = r.error ? 'var(--x-red)' : 'var(--x-green)';
  out.textContent = r.error ? `⚠ ${r.error}` : r.text;
}

// ---------------- victory ----------------
async function victory() {
  const s = st();
  root.replaceChildren(h(`
    <section class="escape">
      <div class="scene" id="scene" style="min-height:300px"><div class="scene-label"></div><div class="scene-tip">inventaire.db déchiffré · tout est au vert</div></div>
      <div class="x-panel victory" style="margin-top:16px">
        <div class="eyebrow" style="color:var(--x-green)">● Incident clos · ${new Date(s.done).toLocaleTimeString('fr-FR')}</div>
        <h1>Serveur récupéré</h1>
        <p class="lead" style="margin:0 auto 8px;max-width:60ch"><span class="mono">inventaire.db</span> est de nouveau lisible. La distribution de 8 h peut avoir lieu, et personne n'a payé un centime.</p>
        <div class="big">${s.score} pts</div>
        <p class="mono" style="color:var(--x-dim)">⏱ ${mmss(s.secs)} · 💡 ${s.hintsUsed} indice(s)</p>
        <form id="lb-form" class="flagbox" style="max-width:480px;margin:16px auto 0">
          <input class="x-input" name="name" maxlength="20" placeholder="Ton pseudo" required aria-label="Pseudo">
          <button class="x-btn">Ajouter mon nom</button>
        </form>
        <div class="feedback" id="lb-fb" role="status"></div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">
          <a class="x-btn" href="#/parc">Voir l'inventaire →</a>
          <button class="x-btn ghost" id="replay">↺ Rejouer</button>
        </div>
      </div>
      <div class="grid two" style="margin-top:16px">
        <div class="x-panel"><h2>🏆 Classement</h2><table class="lb"><thead><tr><th>#</th><th>Analyste</th><th>Score</th><th>Temps</th></tr></thead><tbody id="lb-body"><tr><td colspan="4">…</td></tr></tbody></table></div>
        <div class="x-panel"><h2>🛡️ Ce qu'on en retient</h2>
          <div class="lessons">
            <div class="x-panel"><h3>Préparer ses requêtes</h3><p>Le panneau collait ta saisie directement dans la requête SQL. Avec une requête préparée (<span class="mono">?</span>), l'apostrophe n'aurait rien cassé.</p></div>
            <div class="x-panel"><h3>Surveiller le DNS</h3><p>Un serveur d'inventaire qui interroge des sous-domaines bizarres à la chaîne, ce n'est pas normal. Garder des logs DNS et filtrer ce qui sort permet de le voir.</p></div>
            <div class="x-panel"><h3>Ne pas bricoler sa crypto</h3><p>Une clé fabriquée à partir du nom de la machine, ça se devine. Et avec une sauvegarde hors ligne, on aurait pu tout restaurer sans jouer du tout.</p></div>
          </div>
        </div>
      </div>
    </section>`));
  $('#replay', root).addEventListener('click', async () => { if (confirm('Rejouer depuis le début ?')) await game.start(); });
  const fillLb = (top) => {
    $('#lb-body', root).innerHTML = top.length ? top.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.score}</td><td>${mmss(e.secs)}</td></tr>`).join('') : '<tr><td colspan="4">Personne pour l’instant. À toi !</td></tr>';
  };
  game.leaderboard().then((r) => root && fillLb(r.top)).catch(() => {});
  $('#lb-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = new FormData(e.target).get('name');
    try {
      const r = await game.joinLeaderboard(name);
      game.setRestoredBy(name);
      fillLb(r.top);
      $('#lb-fb', root).className = 'feedback ok'; $('#lb-fb', root).textContent = '✓ C’est noté.';
      e.target.remove();
    } catch (err) { $('#lb-fb', root).className = 'feedback bad'; $('#lb-fb', root).textContent = err.message; }
  });
  if (toolboxEl) toggleToolbox(false);
  mountScene();
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.append(t);
  setTimeout(() => t.remove(), 2400);
}
