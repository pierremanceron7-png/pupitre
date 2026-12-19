// Ce que la partition devrait donner au micro, calculé à partir du MusicXML :
// une colonne tous les 50 ms au tempo de base, avec les harmoniques des tuyaux,
// la soubasse de 16 pieds et la traîne de la réverbération.

import { LOW, BANDS, HOP_SEC } from './features.js';

// Harmoniques d'un mélange de jeux de 8, 4 et 2 pieds : [écart en demi-tons, force].
const PARTIALS = [[0, 1], [12, 0.85], [19, 0.55], [24, 0.6], [28, 0.3], [31, 0.3], [36, 0.3]];

export function buildReference(score, timeline, { rt60 = 6, partials = PARTIALS } = {}) {
  const n = Math.max(2, Math.ceil(timeline.duration / HOP_SEC) + 1);
  const pedal = score.staves >= 3 ? score.staves - 1 : -1;
  const act = new Float32Array(n * 128), hit = new Float32Array(n * 128);   // hauteurs tenues / attaquées
  const sounding = new Uint8Array(n), onsets = new Set();
  for (const nt of score.notes) {
    const a = timeline.toSec(nt.onQ) / HOP_SEC, b = timeline.toSec(nt.offQ) / HOP_SEC, i0 = Math.min(n - 1, Math.round(a)), i1 = Math.max(i0 + 1, Math.round(b));
    onsets.add(i0);
    const put = (m, g) => {
      if (m < 0 || m > 127) return;
      for (let i = i0; i < i1 && i < n; i++) act[i * 128 + m] = Math.max(act[i * 128 + m], g);
      for (let i = i0; i < i0 + 4 && i < n; i++) hit[i * 128 + m] = Math.max(hit[i * 128 + m], g);
    };
    put(nt.midi, 1); if (nt.staff === pedal) put(nt.midi - 12, 0.8);
    for (let i = i0; i < i1 && i < n; i++) sounding[i] = 1;
  }
  // Réverbération : une note relâchée s'éteint peu à peu au lieu de disparaître.
  const keep = 10 ** ((-3 * HOP_SEC) / rt60);
  for (let i = 1; i < n; i++) for (let m = 0; m < 128; m++) { const t = act[(i - 1) * 128 + m] * keep; if (t > act[i * 128 + m] && t > 0.01) act[i * 128 + m] = t; }

  const project = (src, centre) => {
    const out = new Float32Array(n * BANDS), avg = new Float32Array(n), dev = new Float32Array(n), tmp = new Float32Array(BANDS);
    for (let i = 0; i < n; i++) {
      tmp.fill(0);
      for (let m = 0; m < 128; m++) { const a = src[i * 128 + m]; if (a) for (const [d, g] of partials) { const k = m + d - LOW; if (k >= 0 && k < BANDS) tmp[k] = Math.max(tmp[k], a * g); } }
      // Centrage : seules comptent les hauteurs qui ressortent. Un bruit plat (souffle, parole) ne ressemble alors à rien.
      let mean = 0, s = 0; for (let k = 0; k < BANDS; k++) { tmp[k] = Math.sqrt(tmp[k]); s += tmp[k] * tmp[k]; }
      const g = 1 / (Math.sqrt(s) || 1); s = 0; for (let k = 0; k < BANDS; k++) { tmp[k] *= g; mean += tmp[k] / BANDS; }
      if (centre) for (let k = 0; k < BANDS; k++) tmp[k] -= mean;
      for (let k = 0; k < BANDS; k++) s += tmp[k] * tmp[k];
      s = Math.sqrt(s); avg[i] = mean; dev[i] = s; if (s) for (let k = 0; k < BANDS; k++) out[i * BANDS + k] = tmp[k] / s;
    }
    return { out, avg, dev };
  };
  // Une attaque ne se voit que si la hauteur ne sonnait pas déjà juste avant.
  for (let i = n - 1; i >= 0; i--) for (let m = 0; m < 128; m++) if (hit[i * 128 + m]) { let was = 0; for (let j = 5; j <= 7; j++) if (i >= j) was = Math.max(was, act[(i - j) * 128 + m]); hit[i * 128 + m] = Math.max(0, hit[i * 128 + m] - was); }
  const hold = project(act, true);
  return { n, hold: hold.out, avg: hold.avg, dev: hold.dev, hit: project(hit, false).out, sounding, onsets: Uint32Array.from([...onsets].sort((a, b) => a - b)) };
}
