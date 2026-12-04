// Mission « Opération Phénix » : flags, hints and generated artefacts.
// Answers are checked server-side against SHA-256 hashes; artefacts for
// puzzle N+1 are only served once puzzle N is solved (see index.js).
const crypto = require('crypto');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const FLAGS = [
  'ECOPARC{sql_1nj3ct10n_byp4ss}',
  'ECOPARC{dns_tunn3l_d3t3ct3d}',
  'ECOPARC{g0l14th_k3y_r3c0v3r3d}',
];
const FLAG_HASHES = FLAGS.map(sha256);

const VICTIM_HOST = 'SRV-ECOPARC-01';
const MASTER_PLAINTEXT = `MASTER_KEY=${FLAGS[2]}`;

const HINT_COST = 150;
const HINTS = [
  [
    "Le mode DEBUG est resté allumé : la requête SQL complète s'affiche sous le formulaire. Regarde où atterrit ce que tu tapes.",
    "Essaie de mettre une apostrophe ' dans l'identifiant. Elle ferme le texte, et la suite est lue comme du SQL.",
    "En SQL, -- transforme la fin de la ligne en commentaire, mot de passe compris. Essaie l'identifiant test'--",
  ],
  [
    "Un serveur d'inventaire n'a pas de raison de faire autant de requêtes DNS. Tape « dns » dans le filtre.",
    "Regarde les noms en goliath-cdn.net : ils sont numérotés 00-, 01-, 02-… et la suite, c'est de l'hexadécimal.",
    "Mets les morceaux bout à bout dans l'ordre, colle le tout dans la boîte à outils et ajoute « Depuis Hex ».",
  ],
  [
    "Les \\xNN sont des lettres codées. Colle le tableau _0x4f2a dans la boîte à outils avec « Décoder \\xNN » pour lire les noms de fonctions.",
    "La clé, c'est le nom de la machine découpé aux tirets, remis à l'envers, recollé et mis en minuscules. Ce nom était dans le message volé.",
    "La clé est 01ecoparcsrv. Dans la boîte à outils : « Depuis Base64 », puis « XOR » avec cette clé.",
  ],
];

// ---------- Puzzle 3 artefacts (reverse + crypto) ----------
function deriveKey(host) {
  return host.split('-').reverse().join('').toLowerCase();
}
function lock(plain, host) {
  const k = deriveKey(host);
  const out = Buffer.from(plain, 'utf8').map((b, i) => b ^ k.charCodeAt(i % k.length));
  return out.toString('base64');
}
const MASTER_CIPHERTEXT = lock(MASTER_PLAINTEXT, VICTIM_HOST);

const LOCKER_SOURCE = String.raw`/* goliath_locker.js — récupéré dans /tmp/.cache/ sur SRV-ECOPARC-01 */
/* GOLIATH LOCKER v2.3 :: "vos données nous appartiennent" */
var _0x4f2a=['\x73\x70\x6c\x69\x74','\x72\x65\x76\x65\x72\x73\x65','\x6a\x6f\x69\x6e',
'\x74\x6f\x4c\x6f\x77\x65\x72\x43\x61\x73\x65','\x63\x68\x61\x72\x43\x6f\x64\x65\x41\x74',
'\x2d','\x6c\x65\x6e\x67\x74\x68'];
function _0xk(_0xh){return _0xh[_0x4f2a[0]](_0x4f2a[5])[_0x4f2a[1]]()[_0x4f2a[2]]('')[_0x4f2a[3]]();}
function _0xl(_0xd,_0xh){var _0xq=_0xk(_0xh),_0xo=[];
for(var _0xi=0;_0xi<_0xd[_0x4f2a[6]];_0xi++){
_0xo.push(_0xd[_0x4f2a[4]](_0xi)^_0xq[_0x4f2a[4]](_0xi%_0xq[_0x4f2a[6]]));}
return btoa(String.fromCharCode.apply(null,_0xo));}
// la clé maîtresse ne quitte jamais la machine… en clair.
fs.writeFileSync('master.enc', _0xl(MASTER_KEY, os.hostname()));
fs.unlinkSync('master.key');`;

// ---------- Puzzle 2 artefact (network forensics) ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXFIL_MESSAGE = `host=${VICTIM_HOST}|file=inventaire.db|flag=${FLAGS[1]}`;

function buildCapture() {
  const rnd = mulberry32(1337);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const IP = { victim: '10.0.4.23', dns: '10.0.0.53', gw: '10.0.0.1', prof: '10.0.4.51', cdi: '10.0.4.77', c2: '185.66.13.37' };
  const ev = [];
  const add = (t, p) => ev.push({ t, ...p });

  const dnsPair = (t, src, name, answer, type = 'A') => {
    const id = Math.floor(rnd() * 0xffff).toString(16).padStart(4, '0');
    add(t, {
      src, dst: IP.dns, proto: 'DNS', info: `Standard query 0x${id} ${type} ${name}`,
      layers: [['DNS', [['Transaction ID', `0x${id}`], ['Flags', '0x0100 Standard query'], ['Query', `${name}: type ${type}, class IN`]]]],
      payload: `${name}`,
    });
    add(t + 0.004 + rnd() * 0.02, {
      src: IP.dns, dst: src, proto: 'DNS', info: `Standard query response 0x${id} ${type} ${name} ${type} ${answer}`,
      layers: [['DNS', [['Transaction ID', `0x${id}`], ['Flags', '0x8180 Standard query response, No error'], ['Query', `${name}: type ${type}, class IN`], ['Answer', `${name}: type ${type}, ${answer}`]]]],
      payload: `${name} ${answer}`,
    });
  };

  // Background traffic over ~150 s.
  const legit = [
    ['fr.wikipedia.org', '185.15.58.224'], ['www.education.gouv.fr', '160.92.168.33'], ['deb.debian.org', '151.101.2.132'],
    ['pronote.lycee-lumieres.fr', '10.0.4.30'], ['framasoft.org', '80.67.160.8'], ['www.qwant.com', '194.187.168.99'],
    ['packages.linuxmint.com', '208.77.20.11'], ['moodle.lycee-lumieres.fr', '10.0.4.31'],
  ];
  for (let t = 0.3; t < 150; t += 2 + rnd() * 5) {
    const r = rnd();
    const client = pick([IP.prof, IP.cdi]);
    if (r < 0.28) {
      const [n, a] = pick(legit); dnsPair(t, client, n, a);
    } else if (r < 0.5) {
      const dst = pick(['185.15.58.224', '160.92.168.33', '80.67.160.8']);
      add(t, { src: client, dst, proto: 'TLS', info: pick(['Client Hello', 'Application Data', 'Application Data', 'Change Cipher Spec']),
        layers: [['TCP', [['Src Port', String(49152 + Math.floor(rnd() * 9000))], ['Dst Port', '443']]], ['TLS', [['Version', 'TLS 1.3'], ['Content', 'Encrypted']]]],
        payload: '\u0017\u0003\u0003' + 'encrypted-application-data' });
    } else if (r < 0.72) {
      const path = pick(['/api/inventory', '/api/stats', '/parc', '/dons', '/static/app.css']);
      add(t, { src: client, dst: IP.victim, proto: 'HTTP', info: `GET ${path} HTTP/1.1`,
        layers: [['TCP', [['Src Port', String(50000 + Math.floor(rnd() * 9000))], ['Dst Port', '80']]], ['HTTP', [['Request', `GET ${path} HTTP/1.1`], ['Host', 'srv-ecoparc-01.lycee.local'], ['User-Agent', 'Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0']]]],
        payload: `GET ${path} HTTP/1.1\r\nHost: srv-ecoparc-01.lycee.local\r\nUser-Agent: Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0\r\n\r\n` });
      add(t + 0.01 + rnd() * 0.05, { src: IP.victim, dst: client, proto: 'HTTP', info: 'HTTP/1.1 200 OK (application/json)',
        layers: [['HTTP', [['Response', 'HTTP/1.1 200 OK'], ['Server', 'nginx/1.24.0'], ['Content-Type', 'application/json']]]],
        payload: 'HTTP/1.1 200 OK\r\nServer: nginx/1.24.0\r\nContent-Type: application/json\r\n\r\n{"ok":true}' });
    } else if (r < 0.84) {
      const who = pick([IP.victim, IP.prof, IP.cdi]);
      add(t, { src: who, dst: 'Broadcast', proto: 'ARP', info: `Who has ${IP.gw}? Tell ${who}`,
        layers: [['ARP', [['Opcode', 'request (1)'], ['Sender IP', who], ['Target IP', IP.gw]]]], payload: '' });
    } else {
      add(t, { src: IP.victim, dst: '10.0.0.123', proto: 'NTP', info: 'NTP Version 4, client',
        layers: [['NTP', [['Mode', 'client (3)'], ['Stratum', '0']]]], payload: '' });
    }
  }

  // The intrusion: the attacker logs into the panel left on the server…
  add(4.2, { src: IP.c2, dst: IP.victim, proto: 'HTTP', info: 'POST /goliath-panel/login HTTP/1.1',
    layers: [['TCP', [['Src Port', '44312'], ['Dst Port', '80']]], ['HTTP', [['Request', 'POST /goliath-panel/login HTTP/1.1'], ['Host', 'srv-ecoparc-01.lycee.local'], ['User-Agent', 'goliath-agent/2.3']]]],
    payload: "POST /goliath-panel/login HTTP/1.1\r\nHost: srv-ecoparc-01.lycee.local\r\nUser-Agent: goliath-agent/2.3\r\n\r\nuser=test&pass=********" });
  add(4.25, { src: IP.victim, dst: IP.c2, proto: 'HTTP', info: 'HTTP/1.1 302 Found (/goliath-panel/home)',
    layers: [['HTTP', [['Response', 'HTTP/1.1 302 Found'], ['Location', '/goliath-panel/home']]]], payload: 'HTTP/1.1 302 Found\r\nLocation: /goliath-panel/home\r\n\r\n' });
  dnsPair(11.7, IP.victim, 'cmd.x.goliath-cdn.net', '"exfil inventaire.db via dns"', 'TXT');

  // …then the server leaks data through DNS queries (DNS tunnelling).
  const hex = Buffer.from(EXFIL_MESSAGE, 'utf8').toString('hex');
  const chunks = hex.match(/.{1,32}/g);
  chunks.forEach((c, i) => {
    const seq = String(i).padStart(2, '0');
    dnsPair(18 + i * 21 + rnd() * 6, IP.victim, `${seq}-${c}.x.goliath-cdn.net`, `10.66.6.${i + 1}`);
  });
  dnsPair(18 + chunks.length * 21 + 4, IP.victim, 'fin.x.goliath-cdn.net', '10.66.6.255');

  ev.sort((a, b) => a.t - b.t);
  return ev.map((e, i) => {
    const payloadLen = Buffer.byteLength(e.payload || '', 'utf8');
    return {
      no: i + 1,
      time: e.t.toFixed(6),
      src: e.src, dst: e.dst, proto: e.proto,
      len: 42 + payloadLen + (e.proto === 'DNS' ? 12 : 20),
      info: e.info,
      layers: [['Frame', [['Arrival', `04 déc. 2026 02:13:${String(Math.floor(e.t) % 60).padStart(2, '0')} CET`], ['Interface', 'eth0 (miroir switch salle serveurs)']]],
        ['IPv4', [['Source', e.src], ['Destination', e.dst]]], ...e.layers],
      payload: e.payload || '',
    };
  });
}

const CAPTURE = buildCapture();

function checkFlag(i, answer) {
  if (typeof answer !== 'string') return false;
  return sha256(answer.trim()) === FLAG_HASHES[i];
}

module.exports = {
  FLAGS, HINTS, HINT_COST, CAPTURE, LOCKER_SOURCE, MASTER_CIPHERTEXT, VICTIM_HOST,
  checkFlag, deriveKey, lock, EXFIL_MESSAGE,
};
