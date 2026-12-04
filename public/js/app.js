// ÉcoParc main app: router + dashboard / parc / dons pages.
// The Cyber Escape section lives in escape.js and shares the same game state:
// solving the mission is what restores the app's encrypted data.
import * as game from './game.js';
import { renderEscape, leaveEscape } from './escape.js';
import { $, esc, h, reducedMotion } from './util.js';

const main = $('#main');
const isRestored = () => !!game.getState()?.done;

// ---------- banner ----------
function renderBanner() {
  const b = $('#banner');
  document.body.classList.toggle('restored', isRestored());
  if (location.hash.startsWith('#/cyber-escape')) { b.innerHTML = ''; return; }
  if (isRestored()) {
    const who = game.restoredBy();
    b.innerHTML = `<div class="banner ok"><span class="grow">✅ <strong>Système restauré.</strong> ${who ? `Merci <strong>${esc(who)}</strong>, l` : 'L'}'inventaire est de nouveau lisible. La distribution de 8 h est maintenue.</span><a class="btn ghost" href="#/cyber-escape">Revoir la mission</a></div>`;
  } else {
    b.innerHTML = `<div class="banner alert"><span class="grow">⚠️ <strong>Incident de sécurité en cours.</strong> Cette nuit, un rançongiciel a chiffré <span class="mono">SRV-ECOPARC-01</span>. Sans ce serveur, impossible de savoir quel PC va à quelle famille, et la distribution est à 8 h.</span><a class="btn danger" href="#/cyber-escape">Aider à récupérer le serveur →</a></div>`;
  }
}

// ---------- pages ----------
const fmt = (n) => n.toLocaleString('fr-FR');

function countUp(el, to, ms = 900) {
  if (reducedMotion()) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / ms); el.textContent = fmt(Math.round(to * (1 - (1 - p) ** 3))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

function dashboard() {
  const ok = isRestored();
  const kpis = [
    ['PC reconditionnés', 214, 'depuis la rentrée 2025'],
    ['kg de CO₂ évités', 33600, '≈ 157 kg par machine réemployée'],
    ['Familles équipées', 162, '+ 9 écoles du secteur'],
    ['Logiciels libres', 100, '% des postes sous Linux'],
  ];
  const months = [['Sep', 18], ['Oct', 31], ['Nov', 47], ['Déc', 52], ['Jan', 22], ['Fév', 26], ['Mar', 18]];
  const max = 52;
  main.replaceChildren(h(`
    <h1>Tableau de bord</h1>
    <p class="lead">Les ordinateurs dont le lycée et les entreprises du coin ne veulent plus, on les récupère. Les élèves effacent les disques, installent Linux, et on les donne aux familles et aux écoles qui en ont besoin.</p>
    <div class="grid kpis">
      ${kpis.map(([l, v, s]) => `<div class="card kpi"><div class="label">${l}</div><div class="value ${ok ? '' : 'locked'}" data-v="${v}">${ok ? '0' : '▓▓▓▓'}</div><div class="sub">${ok ? s : 'données chiffrées par GOLIATH'}</div></div>`).join('')}
    </div>
    <div class="grid two">
      <div class="card">
        <h2>Machines reconditionnées par mois</h2>
        ${ok ? `<svg class="chart" viewBox="0 0 420 200" role="img" aria-label="Histogramme des machines reconditionnées par mois, pic de 52 en décembre">
          ${months.map(([m, v], i) => {
            const bh = (v / max) * 140; const x = 20 + i * 57;
            return `<rect x="${x}" y="${170 - bh}" width="34" height="${bh}" rx="5" fill="${m === 'Déc' ? 'var(--green)' : 'var(--green-2)'}" opacity="${m === 'Déc' ? 1 : .55}"><title>${m} : ${v} PC</title></rect>
            <text x="${x + 17}" y="188" text-anchor="middle" font-size="12" fill="var(--ink-2)">${m}</text>
            <text x="${x + 17}" y="${164 - bh}" text-anchor="middle" font-size="12" fill="var(--ink)">${v}</text>`;
          }).join('')}
        </svg>` : `<p class="muted">🔒 Les chiffres sont bloqués tant que le serveur est chiffré.</p><a class="btn danger" href="#/cyber-escape">Donner un coup de main</a>`}
      </div>
      <div class="card">
        <h2>Prochaine distribution</h2>
        <p><strong>Vendredi 4 décembre, 8 h 00</strong> — gymnase du lycée.</p>
        <ul class="steps">
          <li><span class="n">1</span><div><strong>Collecte</strong><br><span class="muted">dons d'entreprises, d'administrations et du lycée</span></div></li>
          <li><span class="n">2</span><div><strong>Effacement & diagnostic</strong><br><span class="muted">par les élèves de la section numérique</span></div></li>
          <li><span class="n">3</span><div><strong>Linux & logiciels libres</strong><br><span class="muted">Mint, PrimTux, LibreOffice, Firefox</span></div></li>
          <li><span class="n">4</span><div><strong>Don</strong><br><span class="muted">familles, écoles, associations</span></div></li>
        </ul>
      </div>
    </div>
  `));
  if (ok) main.querySelectorAll('.kpi .value').forEach((el) => countUp(el, +el.dataset.v));
}

async function parc() {
  main.replaceChildren(h(`<h1>Parc informatique</h1><p class="lead">Inventaire servi par <span class="mono">SRV-ECOPARC-01</span>.</p><div class="card"><p class="muted">Chargement…</p></div>`));
  let data;
  try { data = await game.inventory(); } catch (e) { $('.card', main).innerHTML = `<p>${esc(e.message)}</p>`; return; }
  const tag = (s) => (s === 'Reconditionné' ? 'ok' : s === 'En test' || s === 'À diagnostiquer' ? 'warn' : s === 'Pièces' ? '' : 'bad');
  $('.card', main).innerHTML = `
    ${data.restored ? '' : `<p style="color:var(--red)"><strong>🔒 inventaire.db est chiffré.</strong> On ne voit plus que les numéros des machines. <a href="#/cyber-escape">Aider à le récupérer</a>.</p>`}
    <div class="table-wrap"><table class="data">
      <thead><tr><th>N°</th><th>Modèle</th><th>Système</th><th>État</th><th>Destination</th><th>CO₂ évité</th></tr></thead>
      <tbody>${data.items.map((r) => `<tr>
        <td class="mono">${esc(r.id)}</td>
        <td class="${data.restored ? '' : 'enc'}">${esc(r.model)}</td>
        <td class="${data.restored ? '' : 'enc'}">${esc(r.os)}</td>
        <td><span class="tag ${tag(r.state)}">${esc(r.state)}</span></td>
        <td class="${data.restored ? '' : 'enc'}">${esc(r.dest)}</td>
        <td>${r.co2 == null ? '—' : `${r.co2} kg`}</td></tr>`).join('')}</tbody>
    </table></div>`;
}

function dons() {
  main.replaceChildren(h(`
    <h1>Donner un ordinateur</h1>
    <p class="lead">Vous changez les ordinateurs de votre entreprise ? Ne les jetez pas. Un PC qui repart pour quelques années, c'est environ 157 kg de CO₂ en moins.</p>
    <div class="grid two">
      <form class="card form" id="don-form">
        <label>Structure <input name="org" required maxlength="80" autocomplete="organization"></label>
        <label>Nombre de machines <input name="n" type="number" min="1" max="500" value="10" required></label>
        <label>Type
          <select name="type"><option>Ordinateurs fixes</option><option>Portables</option><option>Écrans</option><option>Mixte</option></select>
        </label>
        <label>Courriel de contact <input name="mail" type="email" required autocomplete="email"></label>
        <button class="btn" type="submit">Proposer le don</button>
        <p id="don-ok" role="status" class="muted"></p>
      </form>
      <div class="card">
        <h2>Nos garanties</h2>
        <ul class="steps">
          <li><span class="n">🔐</span><div><strong>Effacement certifié</strong><br><span class="muted">écrasement complet des disques, attestation fournie</span></div></li>
          <li><span class="n">🐧</span><div><strong>100 % libre</strong><br><span class="muted">aucune licence à racheter, aucune télémétrie</span></div></li>
          <li><span class="n">🎓</span><div><strong>Pédagogie</strong><br><span class="muted">les élèves apprennent en reconditionnant</span></div></li>
        </ul>
      </div>
    </div>`));
  $('#don-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = new FormData(e.target).get('n');
    $('#don-ok').textContent = `Merci ! Votre proposition de ${n} machine(s) a été enregistrée (démo : aucune donnée n'est envoyée). Soit environ ${fmt(n * 157)} kg de CO₂ évités.`;
    e.target.reset();
  });
}

// ---------- router ----------
const routes = { '/': dashboard, '/parc': parc, '/dons': dons, '/cyber-escape': () => renderEscape(main) };
let current = null;

function route() {
  const path = (location.hash.replace(/^#/, '') || '/').split('?')[0];
  const view = routes[path] || dashboard;
  if (current === '/cyber-escape' && path !== '/cyber-escape') leaveEscape();
  current = path;
  document.body.classList.toggle('escape-mode', path === '/cyber-escape');
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === path));
  renderBanner();
  view();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

game.onChange(renderBanner);
window.addEventListener('hashchange', route);
game.refresh().finally(route);
