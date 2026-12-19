// Transformée de Fourier réelle (taille puissance de 2), tables précalculées.
export class FFT {
  constructor(n) {
    this.n = n; const h = n >> 1; this.h = h;
    this.re = new Float32Array(h); this.im = new Float32Array(h);
    this.cos = new Float32Array(h); this.sin = new Float32Array(h);
    for (let i = 0; i < h; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    this.rev = new Uint32Array(h);
    const bits = Math.log2(h);
    for (let i = 0; i < h; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.win = new Float32Array(n); let s = 0;
    for (let i = 0; i < n; i++) { this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); s += this.win[i]; }
    this.norm = 2 / s;
    this.mag = new Float32Array(h);
  }
  /** Module du spectre des n derniers échantillons d'un tampon circulaire. `end` = indice suivant le dernier. */
  magnitude(ring, end) {
    const { n, h, re, im, cos, sin, rev, win, mag, norm } = this, mask = ring.length - 1, st = end - n + ring.length;
    // Signal réel : on transforme n/2 points complexes, puis on démêle.
    for (let i = 0; i < h; i++) { const r = rev[i]; re[r] = ring[(st + 2 * i) & mask] * win[2 * i]; im[r] = ring[(st + 2 * i + 1) & mask] * win[2 * i + 1]; }
    for (let size = 2; size <= h; size <<= 1) {
      const half = size >> 1, step = (n / size) | 0;
      for (let i = 0; i < h; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half, wr = cos[k], wi = -sin[k];
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    mag[0] = 0;
    for (let i = 1; i < h; i++) {
      const j = h - i, er = (re[i] + re[j]) / 2, ei = (im[i] - im[j]) / 2, or = (im[i] + im[j]) / 2, oi = (re[j] - re[i]) / 2;
      const xr = er + or * cos[i] + oi * sin[i], xi = ei + oi * cos[i] - or * sin[i];
      mag[i] = Math.sqrt(xr * xr + xi * xi) * norm;
    }
    return mag;
  }
}
