// Suivi automatique : à chaque instant, où en est l'organiste dans la partition ?
//
// C'est une déformation temporelle en ligne (DTW) sous forme probabiliste : au lieu de
// garder un seul chemin, on garde un poids pour chaque couple (position, vitesse).
// - une note tenue laisse avancer la position au tempo, mais pas au-delà de l'accord
//   suivant tant que celui-ci ne s'entend pas ;
// - la vitesse nulle fait partie des possibilités : un arrêt est un cas normal ;
// - un poids minuscule est semé en permanence au début des mesures : si l'organiste a
//   repris ailleurs, ce poids grossit tout seul et le suivi se recale.

import { BANDS, HOP_SEC } from './features.js';

const SPEEDS = [0, 0.5, 0.6, 0.71, 0.84, 1, 1.19, 1.41, 1.68, 2];
const NS = SPEEDS.length;

export const PARAMS = {
  kHold: 2.5,       // poids de la ressemblance du son tenu
  kHit: 5,          // poids de la ressemblance des attaques
  change: 0.015,    // par image : probabilité de changer un peu de vitesse
  stop: 0.003, go: 0.1,
  jump: 1e-9,       // par image : probabilité d'avoir repris ailleurs sans s'arrêter
  resume: 0.01,     // la même, au moment où le son repart après une chute de niveau
  latency: 0.26,    // retard de l'analyse et de l'acoustique, en secondes
  match: 0.38,      // en dessous, ce qu'on entend n'est pas ce morceau (parole, toux, souffle)
};

export class Follower {
  /**
   * ref       : référence calculée par buildReference
   * landmarks : colonnes où l'on peut reprendre (débuts de mesure)
   * speed     : vitesse attendue par rapport au tempo de base
   */
  constructor(ref, landmarks, { speed = 1, params = {} } = {}) {
    this.ref = ref; this.n = ref.n; this.marks = landmarks; this.p = { ...PARAMS, ...params };
    this.base = speed;
    const grid = () => Array.from({ length: NS }, () => new Float32Array(this.n));
    this.w = grid(); this.tmp = grid(); this.mix = new Float32Array(this.n);
    this.sim = new Float32Array(this.n); this.ll = new Float32Array(this.n); this.sum = new Float64Array(this.n + 1);
    this.relocate(0);
  }

  /** Place tout le poids à la colonne i (départ), ou entre i et `to` (mesure touchée pendant le jeu). */
  relocate(i, { to = i, waiting = true } = {}) {
    const clip = (x) => Math.max(0, Math.min(this.n - 1, Math.round(x))); i = clip(i); to = Math.max(i, clip(to));
    for (const a of this.w) a.fill(0);
    for (let j = i; j <= to; j++) for (let k = 1; k < NS; k++) this.w[k][j] = this.#near(k) * (1 - (0.7 * (j - i)) / (to - i + 1));
    this.pos = i; this.speed = this.base; this.mass = 1; this.fit = 0.8; this.waiting = waiting; this.heard = 0;
    this.top = 0; this.low = 0; this.quiet = 0; this.trial = 0;
    this.#normalise();
  }

  /** Vraisemblance de la vitesse k, autour de la vitesse habituelle de l'organiste. */
  #near(k) { return Math.exp(-((Math.log(SPEEDS[k] / this.base) / 0.3) ** 2) / 2); }

  #normalise() {
    let s = 0; for (const a of this.w) for (let i = 0; i < this.n; i++) s += a[i];
    const g = 1 / (s || 1); for (const a of this.w) for (let i = 0; i < this.n; i++) a[i] *= g;
  }

  #advance(jump) {
    const { n, w, tmp, p, mix } = this, c = p.change, last = n - 1;
    let t = 0; const restart = SPEEDS.map((v, k) => { const x = v ? this.#near(k) : 0; t += x; return x; });
    for (let k = 0; k < NS; k++) {
      const dst = tmp[k], v = SPEEDS[k], f = Math.floor(v), r = v - f, r1 = 1 - r;
      // 1. changement de vitesse, arrêt ou redémarrage
      if (k === 0) {
        const z = w[0], keep = 1 - p.go; for (let i = 0; i < n; i++) mix[i] = z[i] * keep;
        for (let j = 1; j < NS; j++) { const a = w[j]; for (let i = 0; i < n; i++) mix[i] += a[i] * p.stop; }
      } else {
        const a = w[k], lo = w[k > 1 ? k - 1 : k], hi = w[k < NS - 1 ? k + 1 : k], z = w[0], g = (p.go * restart[k]) / t, keep = 1 - p.stop - 2 * c;
        for (let i = 0; i < n; i++) mix[i] = a[i] * keep + (lo[i] + hi[i]) * c + z[i] * g;
      }
      // 2. avancée de v colonnes
      dst.fill(0);
      if (r === 0) for (let i = 0; i + f < n; i++) dst[i + f] = mix[i];
      else { dst[f] = mix[0] * r1; for (let i = f + 1; i < n; i++) dst[i] = mix[i - f] * r1 + mix[i - f - 1] * r; }
      for (let i = Math.max(0, n - f - 1); i < n; i++) { if (i + f > last) dst[last] += mix[i] * r1; if (i + f + 1 > last) dst[last] += mix[i] * r; }
    }
    // 3. reprise ailleurs, surtout près de l'endroit où l'on était
    const M = this.marks, g = M.map((m) => 0.25 / M.length + (0.75 * Math.exp(-Math.abs(m - this.pos) / 300)) / 8), s = g.reduce((x, y) => x + y, 0);
    for (let j = 0; j < M.length; j++) for (let k = 1; k < NS; k++) tmp[k][M[j]] += (jump * g[j] * restart[k]) / (s * t);
    this.w = tmp; this.tmp = w;
  }

  /** Une image d'analyse toutes les 50 ms. `sound` : le niveau dépasse le seuil du micro. */
  step(frame, sound) {
    const { n, ref, ll, sim, p } = this, A = frame.chroma, O = frame.onset, st = Math.min(1, frame.onsetStrength * 1.5) / (frame.onsetStrength || 1), hold = ref.hold, hit = ref.hit;
    let mean = 0, dev = 0; for (let k = 0; k < BANDS; k++) mean += A[k] / BANDS; const total = mean * BANDS; for (let k = 0; k < BANDS; k++) dev += (A[k] - mean) ** 2; dev = 1 / (Math.sqrt(dev) || 1);
    if (!sound) { this.heard = 0; this.quiet += HOP_SEC; this.low = 1; return this.#report(false); }

    for (let i = 0, o = 0; i < n; i++, o += BANDS) {
      let s = 0, h = 0; for (let k = 0; k < BANDS; k++) { const a = A[k]; s += a * hold[o + k]; h += O[k] * hit[o + k]; }
      sim[i] = s * dev; ll[i] = p.kHold * (s * ref.dev[i] + total * ref.avg[i]) + p.kHit * st * h;
    }
    // Est-ce bien ce morceau qu'on entend ? Sinon on ne bouge pas.
    const here = Math.round(this.pos); let near = 0, far = 0;
    for (let i = Math.max(0, here - 30); i <= Math.min(n - 1, here + 50); i++) if (sim[i] > near) near = sim[i];
    for (const m of this.marks) if (sim[Math.min(n - 1, m + 3)] > far) far = sim[Math.min(n - 1, m + 3)];
    if (near < p.match && far < p.match + 0.2) { this.heard = 0; this.fit += 0.03 * (near - this.fit); return this.#report(false); }
    if (this.waiting) {
      // Départ : la ressemblance doit tenir un quart de seconde, une toux ne suffit pas.
      if (near < p.match + 0.05) { this.heard = 0; return this.#report(false); }
      if (++this.heard < 5) return this.#report(false);
      const from = this.pos; this.relocate(from + 4 * this.base, { waiting: false }); this.trial = 60; this.from = from; this.fit = near;
    }
    // Faux départ (quelqu'un parle, un bruit résonne) : retour à l'attente, au même endroit.
    if (this.trial > 0) { this.trial--; if (this.fit < p.match) { this.relocate(this.from); return this.#report(false); } }

    // Chute de niveau puis nouvelle attaque : l'organiste s'était arrêté, il peut repartir d'ailleurs.
    this.top = Math.max(frame.rms, this.top * 0.993);
    this.low = frame.rms < 0.22 * this.top ? this.low + HOP_SEC : this.low >= 0.4 ? this.low : 0;
    const resumed = this.low >= 0.4 && (frame.rms > 0.35 * this.top || frame.onsetStrength > 0.5);
    if (resumed) { this.low = 0; this.top = Math.max(frame.rms, this.top * 0.5); }
    this.quiet = 0;

    this.#advance(resumed ? p.resume : p.jump);
    let max = -Infinity; for (let i = 0; i < n; i++) if (ll[i] > max) max = ll[i];
    for (let i = 0; i < n; i++) ll[i] = Math.exp(ll[i] - max);
    for (const a of this.w) for (let i = 0; i < n; i++) a[i] *= ll[i];
    this.#normalise();
    this.#locate(); this.fit += 0.03 * (sim[Math.round(this.pos)] - this.fit);
    if (this.speed > 0.4 && this.mass > 0.6) this.base += 0.004 * (this.speed - this.base);
    return this.#report(true);
  }

  /** Position : moyenne autour de la zone la plus probable, et non moyenne de tout le morceau. */
  #locate() {
    const { n, w, sum } = this, R = 20;
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < NS; k++) s += w[k][i]; sum[i + 1] = sum[i] + s; }
    let best = 0, bi = 0; for (let i = 0; i < n; i++) { const s = sum[Math.min(n, i + R + 1)] - sum[Math.max(0, i - R)]; if (s > best) { best = s; bi = i; } }
    let e = 0, t = 0, v = 0;
    for (let i = Math.max(0, bi - R); i <= Math.min(n - 1, bi + R); i++) for (let k = 0; k < NS; k++) { const x = w[k][i]; e += x * i; t += x; v += x * SPEEDS[k]; }
    this.pos = e / t; this.speed = v / t; this.mass = best;
  }

  #report(moving) {
    return { pos: this.pos, ahead: Math.min(this.n - 1, this.pos + (moving ? this.speed * (this.p.latency / HOP_SEC) : 0)), speed: moving ? this.speed : 0, mass: this.mass, fit: this.fit, waiting: this.waiting, quiet: this.quiet, moving };
  }
}

/**
 * Ce que voit l'organiste : un curseur qui avance sans trembler. Les petites corrections
 * sont absorbées, un grand saut n'est suivi que s'il se confirme. Unités : secondes au tempo de base.
 */
export class Cursor {
  constructor() { this.reset(0); }
  reset(t) { this.t = t; this.v = 0; this.far = 0; this.target = t; this.doubt = 0; this.state = 'attend'; }
  update(r) {
    if (r.waiting) return this;
    const target = r.ahead * HOP_SEC, d = target - this.t;
    if (Math.abs(d) < 1.6) { this.far = 0; this.v = Math.max(0, r.speed + d * 1.5); if (!r.moving) this.v = 0; }
    else {
      // Loin : on attend que la nouvelle position se confirme et avance de façon cohérente.
      const coherent = Math.abs(target - this.target) < 0.6 && r.mass > 0.55 && r.moving; this.far = coherent ? this.far + HOP_SEC : 0;
      this.v = r.moving && d > 0 && d < 6 ? r.speed * 1.5 : 0;
      if (this.far >= (Math.abs(d) < 6 ? 0.5 : 1.2)) { this.t = target; this.v = r.speed; this.far = 0; }
    }
    this.target = target;
    const bad = r.moving ? r.mass < 0.35 || r.fit < 0.42 : r.fit < 0.4; this.doubt = Math.max(0, Math.min(3, this.doubt + (bad ? HOP_SEC : -2 * HOP_SEC)));
    this.state = this.doubt >= 2.5 ? 'perdu' : this.state === 'perdu' && this.doubt > 0.5 ? 'perdu' : 'suit';
    this.t += this.v * HOP_SEC;
    return this;
  }
}
