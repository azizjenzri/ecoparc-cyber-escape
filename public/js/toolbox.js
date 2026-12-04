// Analyst toolbox: a tiny CyberChef-style recipe runner, all in the browser.
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: false });

export const OPS = {
  unescape: { label: 'Décoder \\xNN', run: (b) => enc.encode(dec.decode(b).replace(/\\x([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))) },
  fromHex: {
    label: 'Depuis Hex',
    run: (b) => {
      const s = dec.decode(b).replace(/\\x/gi, '').replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '');
      if (s.length % 2) throw new Error('Hex de longueur impaire.');
      return Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16));
    },
  },
  toHex: { label: 'Vers Hex', run: (b) => enc.encode([...b].map((x) => x.toString(16).padStart(2, '0')).join('')) },
  fromB64: {
    label: 'Depuis Base64',
    run: (b) => {
      const s = dec.decode(b).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      let bin;
      try { bin = atob(s); } catch { throw new Error('Base64 invalide.'); }
      return Uint8Array.from(bin, (c) => c.charCodeAt(0));
    },
  },
  toB64: { label: 'Vers Base64', run: (b) => enc.encode(btoa(String.fromCharCode(...b))) },
  xor: {
    label: 'XOR (clé)',
    needsKey: true,
    run: (b, key) => {
      if (!key) throw new Error('XOR : saisis une clé.');
      const k = enc.encode(key);
      return b.map((x, i) => x ^ k[i % k.length]);
    },
  },
  rot13: { label: 'ROT13', run: (b) => enc.encode(dec.decode(b).replace(/[a-z]/gi, (c) => { const o = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - o + 13) % 26) + o); })) },
  reverse: { label: 'Inverser', run: (b) => Uint8Array.from(b).reverse() },
};

export function runRecipe(input, recipe) {
  try {
    let bytes = enc.encode(input);
    for (const step of recipe) bytes = OPS[step.op].run(bytes, step.key);
    const text = dec.decode(bytes);
    const printable = [...bytes].every((x) => x === 9 || x === 10 || x === 13 || x >= 32);
    return { text: printable ? text : `${text}\n\n[hex] ${[...bytes].map((x) => x.toString(16).padStart(2, '0')).join(' ')}` };
  } catch (e) {
    return { error: e.message };
  }
}
