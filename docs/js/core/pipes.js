// Son d'orgue calculé, sans aucun enregistrement : chaque tuyau est une somme d'harmoniques
// tirée d'un spectre (transformée inverse), donc une boucle parfaite, légèrement vivante.
// Les décroissances d'harmoniques sont des ordres de grandeur relevés sur de vrais tuyaux.

export const REGISTRATIONS = ['doux', 'fonds', 'plein', 'tutti'];

// jeu : [famille, rapport au 8 pieds, niveau]
const JEUX = {
  doux: { mains: [['bourdon', 1, 1], ['gambe', 1, 0.32], ['flute', 2, 0.2]], pied: [['bourdon', 0.5, 1], ['flute', 1, 0.4]] },
  fonds: { mains: [['principal', 1, 1], ['bourdon', 1, 0.6], ['principal', 2, 0.42]], pied: [['bourdon', 0.5, 1], ['principal', 1, 0.6]] },
  plein: { mains: [['principal', 1, 1], ['bourdon', 1, 0.5], ['principal', 2, 0.6], ['principal', 4, 0.42], ['mixture', 6, 0.24], ['mixture', 8, 0.22]], pied: [['principal', 0.5, 1], ['principal', 1, 0.7], ['principal', 2, 0.4]] },
  tutti: { mains: [['bourdon', 0.5, 0.35], ['principal', 1, 0.9], ['principal', 2, 0.55], ['principal', 4, 0.42], ['mixture', 6, 0.24], ['mixture', 8, 0.22], ['anche', 1, 0.75], ['anche', 2, 0.3]], pied: [['principal', 0.5, 0.9], ['principal', 1, 0.6], ['principal', 2, 0.35], ['anche', 0.5, 0.8], ['anche', 1, 0.35]] },
};

/** Niveau de l'harmonique h en dB. k : 0 au do grave, 1 quatre octaves plus haut. */
const FAMILLE = {
  principal: (h, k) => -(3.2 + 2.8 * k) * (h - 1) ** 0.92,
  mixture: (h, k) => -(5 + 4 * k) * (h - 1),
  bourdon: (h, k) => (h & 1 ? -(11 + 7 * k) * ((h - 1) / 2) ** 0.85 : -(28 + 12 * k) - 3 * (h - 2)),
  flute: (h, k) => -(8 + 9 * k) * (h - 1) ** 0.8,
  gambe: (h, k) => (h === 1 ? -3 : -(3.6 + 2 * k) * (h - 2)),
  anche: (h, k, f) => -0.7 * (h - 1) - (h * f > 1500 ? 15 * Math.log2((h * f) / 1500) : 0),
};

function hasard(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const plans = new Map();
/** Transformée de Fourier inverse complexe, sur place, taille puissance de 2. */
function ifft(re, im) {
  const n = re.length; let p = plans.get(n);
  if (!p) {
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
    for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    plans.set(n, (p = { cos, sin, rev }));
  }
  const { cos, sin, rev } = p;
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let j = 0, k = 0; j < half; j++, k += step) {
      const wr = cos[k], wi = sin[k];
      for (let a = j; a < n; a += size) { const b = a + half, tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; }
    }
  }
}

/** Sensibilité de l'oreille (pondération A adoucie), pour que toutes les notes paraissent aussi fortes. */
function oreille(f) { const f2 = f * f, a = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); return Math.max(0.05, a * 1.26) ** 0.6; }

/**
 * Le son d'une touche : { data, loopStart, loopEnd, rate }.
 * data commence par l'attaque, puis une boucle ; rate corrige la hauteur (à quelques millièmes près).
 */
export function pipeSound(registration, pied, midi, sampleRate) {
  const jeux = JEUX[registration][pied ? 'pied' : 'mains'], f0 = hz(midi);
  const n = 2 ** (Math.round(Math.log2(sampleRate * (midi < 72 ? 2.7 : 1.4)))), df = sampleRate / n;
  // Le 16 pieds (f0/2) tombe juste sur une raie : tous les jeux à l'unisson sont alors exactement accordés.
  const k0 = 2 * Math.round(f0 / 2 / df), rate = f0 / (k0 * df), top = Math.min(0.45 * sampleRate, 13000);
  const re = new Float64Array(n), im = new Float64Array(n), k = Math.min(1.2, Math.max(0, (midi - 36) / 48));
  let force = 0;
  jeux.forEach(([famille, rapport, niveau], r) => {
    let pas = k0 * rapport; while (famille === 'mixture' && pas * df > 5200) pas /= 2;      // reprises du plein jeu
    const rnd = hasard(midi * 97 + r * 7919 + (pied ? 31 : 0) + famille.length * 131), faux = r ? 2 ** (((rnd() - 0.5) * 3) / 1200) : 1, kk = Math.min(1.3, Math.max(0, k + Math.log2(pas / k0) / 4));
    for (let h = 1; h <= 40; h++) {
      const f = pas * h * df; if (f > top) break;
      const db = FAMILLE[famille](h, kk, pas * df) + (h > 1 ? (rnd() - 0.5) * 6 : 0); if (db < -62) { if (famille === 'bourdon') continue; break; }
      const a = niveau * 10 ** (db / 20), centre = Math.round(pas * h * faux);
      // Une raie nette, et deux voisines faibles : le tuyau respire sans trembler.
      for (const [d, g] of [[0, 1], [-1, 0.05 + 0.05 * rnd()], [1, 0.05 + 0.05 * rnd()]]) { const ph = 2 * Math.PI * rnd(), i = centre + d; re[i] += a * g * Math.cos(ph); im[i] += a * g * Math.sin(ph); }
      force += (a * oreille(f)) ** 2;
    }
  });
  // Souffle : à peine audible, il évite le côté « électronique ».
  const vent = hasard(midi * 13 + 5), souffle = 0.0009 * Math.sqrt(force) * Math.sqrt(4096 / n);
  for (let i = Math.floor(250 / df), z = Math.floor(5000 / df); i < z; i++) { const ph = 2 * Math.PI * vent(); re[i] += souffle * Math.cos(ph); im[i] += souffle * Math.sin(ph); }
  ifft(re, im);

  const gain = 0.1 / Math.sqrt(force / 2), debut = Math.round(0.3 * sampleRate), data = new Float32Array(debut + n);
  // Attaque : plus lente dans le grave, avec le petit bruit d'air du tuyau qui se met à parler.
  const monte = (0.018 + 0.075 * (1 - Math.min(1, k)) ** 1.5) * sampleRate, chiff = pied ? 0.012 : 0.02, w = (2 * Math.PI * Math.min(6000, f0 * 3)) / sampleRate, rr = 0.985;
  let y1 = 0, y2 = 0;
  for (let i = 0; i < debut + n; i++) {
    let v = re[(i - debut + n) % n] * gain;
    if (i < debut) {
      if (i < monte) { const s = Math.sin((Math.PI / 2) * (i / monte)); v *= s * s; }
      const e = Math.min(1, i / (0.004 * sampleRate)) * Math.exp(-i / (0.03 * sampleRate)) * (i > debut * 0.8 ? (debut - i) / (debut * 0.2) : 1);
      const y = (vent() - 0.5) * 2 * (1 - rr) * 6 + 2 * rr * Math.cos(w) * y1 - rr * rr * y2; y2 = y1; y1 = y; v += y * chiff * e;
    }
    data[i] = v;
  }
  return { data, loopStart: debut / sampleRate, loopEnd: (debut + n) / sampleRate, rate };
}

/** Acoustique d'une petite église : deux canaux de bruit qui s'éteint, plus vite dans l'aigu. */
export function churchImpulse(sampleRate, seconds = 2.6) {
  const n = Math.round(sampleRate * seconds), out = [new Float32Array(n), new Float32Array(n)];
  out.forEach((x, c) => {
    const rnd = hasard(901 + c); let lp = 0, hp = 0; const pre = Math.round(0.012 * sampleRate);
    for (let i = pre; i < n; i++) {
      const t = i / sampleRate, a = Math.exp(-2 * Math.PI * (700 + 7000 * Math.exp(-t * 2.2)) / sampleRate);
      lp = a * lp + (1 - a) * (rnd() * 2 - 1); hp += 0.012 * (lp - hp);
      x[i] = (lp - hp) * Math.exp((-6.9 * t) / seconds) * Math.min(1, (i - pre) / (0.03 * sampleRate)) * Math.min(1, (n - i) / (0.1 * sampleRate));
    }
    for (const [ms, g] of [[17, 0.05], [29, 0.04], [41, 0.035], [58, 0.025]]) x[Math.round(((ms + c * 3.7) / 1000) * sampleRate)] += g;
    let s = 0; for (const v of x) s += v * v; s = 1 / Math.sqrt(s); for (let i = 0; i < n; i++) x[i] *= s;
  });
  return out;
}
