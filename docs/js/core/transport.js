// Mode 1 : la partition mène. Horloge pure, sans écran ni son, donc testable.

import { beatLength, measureAt } from './score.js';

export class Transport {
  constructor(score, timeline) {
    this.score = score; this.tl = timeline;
    this.bpm = timeline.baseBpm;
    this.state = 'stop';        // stop | count | run | pause | end
    this.q = 0; this.t = 0;     // position en noires, et en secondes au tempo de base
    this.countMeasures = 1;
  }
  get ratio() { return this.bpm / this.tl.baseBpm; }
  get measure() { return measureAt(this.score, this.q); }
  setTimeline(tl) { const r = this.ratio; this.tl = tl; this.bpm = r * tl.baseBpm; this.t = tl.toSec(this.q); }
  /** Le tempo change sans que le curseur saute : seule la vitesse change. */
  setBpm(bpm) { this.bpm = Math.min(240, Math.max(15, Math.round(bpm))); }

  goto(q) { this.q = Math.min(Math.max(0, q), this.score.lengthQ); this.t = this.tl.toSec(this.q); if (this.state === 'end') this.state = 'stop'; }
  gotoMeasure(mi) { const ms = this.score.measures; this.goto(ms[Math.min(Math.max(0, mi), ms.length - 1)].startQ); }

  /** Décompte puis départ, toujours au début d'une mesure. */
  start() {
    if (this.state === 'end') this.gotoMeasure(0);
    this.gotoMeasure(this.measure);
    const m = this.score.measures[this.measure], beat = beatLength(m);
    const startSec = this.tl.toSec(m.startQ);
    // Le décompte bat au tempo réel du début de cette mesure.
    const secPerBeat = Math.max(0.05, this.tl.toSec(m.startQ + Math.min(beat, m.lenQ)) - startSec) * (beat / Math.min(beat, m.lenQ));
    this.countBeats = Math.max(1, Math.round((m.beats * 4) / m.beatType / beat)) * this.countMeasures;
    this.countPos = 0; this.countLen = secPerBeat;
    this.state = this.countMeasures > 0 ? 'count' : 'run';
  }
  pause() { if (this.state === 'run' || this.state === 'count') this.state = 'pause'; }

  /** Recul d'une mesure : début de la mesure en cours si on y est déjà bien entré, sinon la précédente. */
  back() {
    const mi = this.measure, m = this.score.measures[mi];
    this.gotoMeasure(this.state === 'run' && this.q - m.startQ > beatLength(m) ? mi : mi - 1);
    if (this.state === 'count') this.start();
  }

  /** Fait avancer l'horloge de dt secondes réelles. */
  tick(dt) {
    if (this.state === 'count') {
      this.countPos += (dt * this.ratio) / this.countLen;
      if (this.countPos < this.countBeats) return;
      dt = ((this.countPos - this.countBeats) * this.countLen) / this.ratio;
      this.state = 'run';
    }
    if (this.state !== 'run') return;
    this.t += dt * this.ratio;
    this.q = this.tl.toQ(this.t);
    if (this.t >= this.tl.duration) { this.q = this.score.lengthQ; this.state = 'end'; }
  }
  /** Temps affiché pendant le décompte : 1, 2, 3… ou null. */
  get countNumber() { return this.state === 'count' ? Math.floor(this.countPos) % (this.countBeats / this.countMeasures) + 1 : null; }
  get countLeft() { return this.state === 'count' ? this.countBeats - Math.floor(this.countPos) : 0; }
}
