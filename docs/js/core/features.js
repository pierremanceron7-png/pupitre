// Du micro à un « portrait » du son : quelles hauteurs sonnent, demi-ton par demi-ton.
//
// Trois fenêtres d'analyse (longue dans le grave, courte dans l'aigu), comme une
// transformée à Q constant. On ne garde que les pics du spectre : les tuyaux tiennent
// des sons très stables, donc des pics nets, alors que le bruit et le souffle n'en font pas.
// Chaque pic est ensuite comparé à ses voisins, ce qui efface en grande partie la
// couleur de la registration et la courbe de réponse du micro.

import { FFT } from './fft.js';

export const LOW = 28, HIGH = 107, BANDS = HIGH - LOW + 1;   // mi 1 (41 Hz) à si 7
export const HOP_SEC = 0.05;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class Analyser {
  constructor(sampleRate) {
    this.dec = Math.max(1, Math.round(sampleRate / 16000));
    this.sr = sampleRate / this.dec;
    this.hop = Math.round(this.sr * HOP_SEC);
    this.ring = new Float32Array(16384); this.pos = 0; this.filled = 0; this.until = this.hop;
    this.acc = 0; this.accN = 0;
    // Filtre anti-repliement : deux cellules passe-bas du 2e ordre.
    const f = Math.min(0.4 * this.sr, 6000) / sampleRate, w = Math.tan(Math.PI * f);
    this.biq = [0.5412, 1.3066].map((Q) => { const n = 1 / (1 + w / Q + w * w); return { b0: w * w * n, a1: 2 * (w * w - 1) * n, a2: (1 - w / Q + w * w) * n, x1: 0, x2: 0, y1: 0, y2: 0 }; });
    this.levels = [{ fft: new FFT(8192), lo: 0, hi: 270 }, { fft: new FFT(4096), lo: 270, hi: 1100 }, { fft: new FFT(2048), lo: 1100, hi: hz(HIGH + 0.5) }];
    this.tuning = 0; this.tc = 1e-6; this.ts = 0;             // diapason : écart au la 440, en demi-tons
    this.raw = new Float32Array(BANDS); this.out = new Float32Array(BANDS); this.hist = [];
    this.onset = new Float32Array(BANDS);
    this.sumSq = 0; this.peak = 0; this.nSq = 0;
  }

  /** Avale des échantillons ; appelle `emit(frame)` toutes les 50 ms. */
  push(samples, emit) {
    const { dec, biq, ring } = this;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i], a = Math.abs(s);
      if (a > this.peak) this.peak = a;
      let x = s;
      if (dec > 1) for (const q of biq) { const y = q.b0 * (x + 2 * q.x1 + q.x2) - q.a1 * q.y1 - q.a2 * q.y2; q.x2 = q.x1; q.x1 = x; q.y2 = q.y1; q.y1 = y; x = y; }
      if (++this.accN < dec) continue;
      this.accN = 0;
      ring[this.pos] = x; this.pos = (this.pos + 1) & 16383; this.filled++;
      this.sumSq += x * x; this.nSq++;
      if (--this.until === 0) { this.until = this.hop; emit(this.#frame()); }
    }
  }

  #frame() {
    const { raw, out, sr } = this; raw.fill(0);
    const rms = Math.sqrt(this.sumSq / this.nSq), peak = this.peak; this.sumSq = this.nSq = this.peak = 0;
    let c = 0, s = 0;
    for (const { fft, lo, hi } of this.levels) {
      const m = fft.magnitude(this.ring, this.pos), bin = sr / fft.n, i0 = Math.max(2, Math.ceil(lo / bin)), i1 = Math.min(fft.h - 2, Math.floor(hi / bin));
      for (let i = i0; i <= i1; i++) {
        const b = m[i]; if (b <= m[i - 1] || b < m[i + 1] || b < 1e-7) continue;
        // Un vrai pic dépasse nettement le creux voisin.
        if (b < 1.6 * Math.min(m[i - 2], m[i + 2])) continue;
        const la = Math.log(m[i - 1] + 1e-12), lb = Math.log(b), lc = Math.log(m[i + 1] + 1e-12), d = (0.5 * (la - lc)) / (la - 2 * lb + lc);
        const note = 69 + 12 * Math.log2(((i + d) * bin) / 440), dev = note - this.tuning, near = Math.round(dev), off = dev - near;
        if (note > 52) { const ang = 2 * Math.PI * (note - Math.round(note)); c += b * Math.cos(ang); s += b * Math.sin(ang); }
        const k = near - LOW; if (k < 0 || k >= BANDS) continue;
        const v = b * Math.exp(-((off / 0.28) ** 2));
        if (v > raw[k]) raw[k] = v;
      }
    }
    // Le diapason de l'orgue (435, 440, 442…, il bouge avec la température) est suivi en continu.
    const en = Math.hypot(c, s);
    if (rms > 1e-5 && en > 0) { this.tc = 0.995 * this.tc + c / en; this.ts = 0.995 * this.ts + s / en; this.tuning = Math.atan2(this.ts, this.tc) / (2 * Math.PI); }

    // Contraste local : chaque hauteur est rapportée à son entourage (± une octave).
    let top = 0; for (let k = 0; k < BANDS; k++) if (raw[k] > top) top = raw[k];
    let norm = 0;
    for (let k = 0; k < BANDS; k++) {
      let e = 0, w = 0;
      for (let j = Math.max(0, k - 12); j <= Math.min(BANDS - 1, k + 12); j++) { const g = 1 - Math.abs(j - k) / 13; e += g * raw[j] * raw[j]; w += g; }
      const env = Math.sqrt(e / w) + 0.004 * top + 1e-9;
      out[k] = Math.sqrt(Math.min(4, raw[k] / env));
      norm += out[k] * out[k];
    }
    norm = Math.sqrt(norm) || 1;
    const cur = new Float32Array(BANDS); for (let k = 0; k < BANDS; k++) cur[k] = out[k] / norm;

    // Attaques : ce qui vient d'apparaître par rapport aux 100 à 250 ms précédentes.
    const h = this.hist; let on = 0;
    for (let k = 0; k < BANDS; k++) {
      let was = 0; for (let j = 2; j <= 5 && j <= h.length; j++) was = Math.max(was, h[h.length - j][k]);
      const d = h.length >= 2 ? Math.max(0, cur[k] - was - 0.03) : 0; this.onset[k] = d; on += d * d;
    }
    on = Math.sqrt(on);
    h.push(cur); if (h.length > 6) h.shift();
    return { chroma: cur, onset: this.onset, onsetStrength: on, rms, peak, tuning: this.tuning };
  }
}
