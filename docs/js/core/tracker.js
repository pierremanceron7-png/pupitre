// Assemble l'analyse, le suivi et le curseur. Utilisé tel quel par la tablette et par les tests.

import { Analyser, HOP_SEC } from './features.js';
import { buildReference } from './reference.js';
import { Follower, Cursor } from './follower.js';
import { buildTimeline } from './timeline.js';

/** Seuil du micro en dB (pleine échelle) pour une sensibilité de 1 à 10. */
export const gateDb = (sensitivity) => -37 - 5 * sensitivity;
const toMeter = (db) => Math.max(0, Math.min(1, (db + 90) / 90));

export class Tracker {
  constructor(score) {
    this.score = score; this.tl = buildTimeline(score);
    this.ref = buildReference(score, this.tl);
    this.col = (q) => this.tl.toSec(q) / HOP_SEC;
    this.marks = score.measures.map((m) => Math.round(this.col(m.startQ)));
    this.gate = gateDb(5); this.follower = null;
  }
  start(q, { sampleRate, speed = 1, sensitivity = 5 }) {
    this.gate = gateDb(sensitivity);
    this.analyser = new Analyser(sampleRate);
    this.follower = new Follower(this.ref, this.marks, { speed: Math.max(0.5, Math.min(2, speed)) });
    this.cursor = new Cursor(); this.idle = 0;
    this.#place(q, null);
  }
  #place(q, endQ) {
    this.follower.relocate(this.col(q), endQ === null ? {} : { to: this.col(endQ), waiting: false });
    this.cursor.reset(this.tl.toSec(q)); this.idle = 0;
  }
  /** L'organiste a touché une mesure. S'il joue, il est quelque part dedans ; sinon on l'attend au début. */
  relocate(q, endQ) { if (this.follower) this.#place(q, this.idle < 1 && !this.follower.waiting ? endQ : null); }

  push(samples, emit) {
    this.analyser.push(samples, (f) => {
      const db = 20 * Math.log10(f.rms + 1e-9), r = this.follower.step(f, db > this.gate), c = this.cursor.update(r);
      this.idle = r.moving ? 0 : this.idle + HOP_SEC;
      const t = Math.min(c.t, this.tl.duration);
      const end = !r.waiting && t > this.tl.duration - 0.8 && this.idle > 1.5;
      emit({ t, v: c.v, q: this.tl.toQ(t), state: end ? 'fin' : c.state, level: toMeter(db), gate: toMeter(this.gate), sound: db > this.gate, clip: f.peak > 0.985, tuning: f.tuning, follower: r });
    });
  }
}
