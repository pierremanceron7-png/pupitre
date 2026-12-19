// Un organiste et une église simulés : interprétation humaine, jeux variés, réverbération, micro de tablette.
export const SR = 16000;
export function hasard(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * Joue la partition comme un humain.
 *  vitesse      : 1 = tempo de base, ou fonction (q) -> vitesse
 *  flottement   : variations lentes du tempo (0.1 = ±10 %)
 *  arrets       : [{ q, sec, tenu }]  arrêt à la position q ; tenu = garde les doigts posés
 *  sauts        : [{ q, vers, sec }]  à la position q, reprend à « vers » après sec secondes
 *  fautes       : proportion de notes fausses ; oublis, ajouts : idem
 * Rend les notes en secondes réelles et verite(t) -> position en noires.
 */
export function interpreter(score, tl, { de = 0, a = score.lengthQ, vitesse = 1, flottement = 0, arrets = [], sauts = [], fautes = 0, oublis = 0, ajouts = 0, gigue = 0.02, attente = 1, seed = 1 } = {}) {
  const rnd = hasard(seed), v = typeof vitesse === 'function' ? vitesse : () => vitesse, notes = [], carte = [[0, de]];
  const evts = [...arrets.map((x) => ({ ...x, type: 'arret' })), ...sauts.map((x) => ({ ...x, type: 'saut' }))].sort((x, y) => x.q - y.q);
  let t = attente, q = de, f = 0, cible = 0, depuis = de;
  carte.push([t, q]);
  const tenues = new Map(), parOn = score.notes; let i = parOn.findIndex((n) => n.onQ >= de - 1e-6);
  const relache = (n, quand) => { const r = tenues.get(n); if (!r) return; tenues.delete(n); r.off = Math.max(r.on + 0.04, quand); };
  const prise = (n, quand) => {
    if (rnd() < oublis) return;
    const faux = rnd() < fautes ? [-2, -1, 1, 2][Math.floor(rnd() * 4)] : 0, r = { on: Math.max(0, quand + (rnd() - 0.5) * 2 * gigue), off: 0, midi: n.midi + faux, staff: n.staff };
    notes.push(r); tenues.set(n, r);
    if (rnd() < ajouts) notes.push({ on: r.on + 0.02, off: r.on + 0.25, midi: n.midi + [1, -1, 3, -5][Math.floor(rnd() * 4)], staff: n.staff });
  };
  const dq = 0.02, fins = [];
  while (q < a - 1e-9) {
    if (evts.length && q >= evts[0].q - 1e-9) {
      const e = evts.shift();
      if (e.type === 'saut') {
        for (const n of [...tenues.keys()]) relache(n, t);
        t += e.sec ?? 0.5; carte.push([t, q]); q = e.vers; depuis = q; carte.push([t + 1e-6, q]); i = parOn.findIndex((n) => n.onQ >= q - 1e-6); fins.length = 0;
        // les notes déjà commencées à cet endroit sont reprises
        for (const n of parOn) if (n.onQ < q - 1e-6 && n.offQ > q + 0.1) { prise(n, t); fins.push(n); }
      } else {
        if (!e.tenu) { const g = [...tenues.keys()]; for (const n of g) relache(n, t); t += e.sec; for (const n of g) if (n.offQ > q + 0.1) prise(n, t); } else t += e.sec;
        carte.push([t, q]);
      }
      continue;
    }
    while (i >= 0 && i < parOn.length && parOn[i].onQ <= q + 1e-9) { prise(parOn[i], t); fins.push(parOn[i]); i++; }
    for (let k = fins.length - 1; k >= 0; k--) if (fins[k].offQ <= q + dq * 0.5) { relache(fins[k], t - 0.02 - 0.04 * rnd()); fins.splice(k, 1); }
    if (rnd() < 0.006) cible = (rnd() * 2 - 1) * flottement; f += (cible - f) * 0.01;
    const q2 = Math.min(a, q + dq); t += (tl.toSec(q2) - tl.toSec(q)) / (v(q) * (1 + f)); q = q2; carte.push([t, q]);
  }
  for (const n of [...tenues.keys()]) relache(n, t);
  let k = 0;
  const verite = (x) => { if (x < carte[k][0]) k = 0; while (k + 1 < carte.length && carte[k + 1][0] <= x) k++; const [t0, q0] = carte[k], n = carte[k + 1]; return !n || n[0] - t0 < 1e-5 ? q0 : q0 + ((n[1] - q0) * (x - t0)) / (n[0] - t0); };
  return { notes, verite, fin: t, debut: attente };
}

// Jeux d'orgue : [pieds relatifs en demi-tons, force, pente des harmoniques, harmoniques impairs seulement]
const JEUX = {
  flute8: [0, 1, 2.6], bourdon8: [0, 1, 1.8, true], montre8: [0, 1, 1.25], gambe8: [0, 0.5, 0.7], octave4: [12, 0.7, 1.3], flute4: [12, 0.5, 2.4], doublette2: [24, 0.45, 1.4],
  quinte: [19, 0.35, 1.6], fourniture: [31, 0.3, 1.5], trompette8: [0, 0.8, 0.45], bombarde16: [-12, 0.8, 0.5], clairon4: [12, 0.5, 0.5], soubasse16: [-12, 1.3, 2.2], bourdon16: [-12, 0.6, 2],
};
export const REGISTRATIONS = {
  doux: { mains: ['bourdon8'], pied: ['soubasse16'] },
  flutes: { mains: ['flute8', 'flute4'], pied: ['soubasse16', 'flute8'] },
  fonds: { mains: ['montre8', 'bourdon8', 'gambe8', 'octave4'], pied: ['soubasse16', 'montre8'] },
  pleinjeu: { mains: ['montre8', 'octave4', 'doublette2', 'fourniture', 'quinte'], pied: ['soubasse16', 'montre8', 'octave4'] },
  tutti: { mains: ['bourdon16', 'montre8', 'octave4', 'doublette2', 'fourniture', 'trompette8', 'clairon4'], pied: ['soubasse16', 'bombarde16', 'montre8', 'trompette8', 'octave4'] },
};

/** Synthèse des tuyaux. `registration` : nom, ou fonction (seconde) -> nom. */
export function tuyaux(jeu, { registration = 'fonds', diapason = 440, seed = 7 } = {}) {
  const rnd = hasard(seed), out = new Float32Array(Math.ceil((jeu.fin + 4) * SR)), maxStaff = Math.max(...jeu.notes.map((n) => n.staff)), reg = typeof registration === 'function' ? registration : () => registration;
  // Plusieurs attaques au même endroit du même tuyau : on fusionne les partiels identiques.
  for (const n of jeu.notes) {
    const r = REGISTRATIONS[reg(n.on)], stops = n.staff === maxStaff && maxStaff >= 2 ? r.pied : r.mains, parts = new Map();
    for (const s of stops) {
      const [d, g, slope, odd] = JEUX[s];
      for (let h = 1; h <= 14; h++) {
        if (odd && h % 2 === 0) continue;
        const key = Math.round((d + 12 * Math.log2(h)) * 10) / 10, f = diapason * 2 ** ((n.midi - 69 + d) / 12) * h; if (f > 6500) break;
        parts.set(key + s, [f * (1 + (rnd() - 0.5) * 0.0012), g * h ** -slope * (0.7 + 0.6 * rnd())]);
      }
    }
    const i0 = Math.floor(n.on * SR), i1 = Math.floor(n.off * SR), len = Math.min(out.length - i0, i1 - i0 + 0.06 * SR);
    for (const [f, g] of parts.values()) {
      const w = (2 * Math.PI * f) / SR, c = 2 * Math.cos(w), ph = rnd() * 6.28; let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w);
      const att = SR * Math.min(0.12, 0.02 + 6 / f), rel = 0.05 * SR, hold = i1 - i0;
      for (let i = 0; i < len; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; out[i0 + i] += y * g * 0.05 * Math.min(1, i / att) * (i < hold ? 1 : Math.max(0, 1 - (i - hold) / rel)); }
    }
  }
  return out;
}

function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let s = 2; s <= n; s <<= 1) { const a = ((inv ? 2 : -2) * Math.PI) / s, h = s >> 1, C = new Float64Array(h), S = new Float64Array(h); for (let k = 0; k < h; k++) { C[k] = Math.cos(a * k); S[k] = Math.sin(a * k); } for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, r = re[q] * C[k] - im[q] * S[k], m = re[q] * S[k] + im[q] * C[k]; re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m; } }
}
export function convoluer(x, h) {
  let N = 1; while (N < 2 * h.length) N <<= 1; const L = N - h.length, out = new Float32Array(x.length + h.length), Hr = new Float64Array(N), Hi = new Float64Array(N); Hr.set(h); fft(Hr, Hi);
  for (let o = 0; o < x.length; o += L) { const r = new Float64Array(N), i = new Float64Array(N); r.set(x.subarray(o, Math.min(x.length, o + L))); fft(r, i); for (let k = 0; k < N; k++) { const a = r[k] * Hr[k] - i[k] * Hi[k]; i[k] = r[k] * Hi[k] + i[k] * Hr[k]; r[k] = a; } fft(r, i, true); for (let k = 0; k < N && o + k < out.length; k++) out[o + k] += r[k] / N; }
  return out;
}
/** Réverbération d'église : bruit décroissant, graves plus longs que les aigus. `direct` = part du son direct. */
export function eglise(x, { rt60 = 4, direct = 0.5, seed = 3 } = {}) {
  const rnd = hasard(seed), n = Math.floor(rt60 * 1.1 * SR), h = new Float32Array(n); let lp = 0, e = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, w = rnd() * 2 - 1; lp += 0.12 * (w - lp); h[i] = (lp * 2.2 * 10 ** ((-3 * t) / rt60) + (w - lp) * 10 ** ((-3 * t) / (rt60 * 0.55))) * Math.min(1, t / 0.015); e += h[i] * h[i]; }
  const g = Math.sqrt((1 - direct) / e); for (let i = 0; i < n; i++) h[i] *= g; h[0] += Math.sqrt(direct);
  return convoluer(x, h);
}
/** Micro de tablette : peu de graves, souffle, saturation éventuelle. */
export function micro(x, { niveau = 0.1, bruit = 0.002, coupe = 120, seed = 5 } = {}) {
  const rnd = hasard(seed), out = new Float32Array(x.length); let e = 0, m = 0; for (const s of x) e += s * s; const g = niveau / Math.sqrt(e / x.length || 1), w = Math.tan((Math.PI * coupe) / SR), k = 1 / (1 + Math.SQRT2 * w + w * w), a1 = 2 * (w * w - 1) * k, a2 = (1 - Math.SQRT2 * w + w * w) * k; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = k * (x[i] - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; m += 0.05 * (rnd() * 2 - 1 - m); out[i] = Math.max(-1, Math.min(1, y * g + bruit * (m * 4 + (rnd() * 2 - 1) * 0.3))); }
  return out;
}
