// Mode Lecture : l'application joue le morceau, avec un orgue calculé sur la tablette (aucun Internet).
import { churchImpulse, hz } from './core/pipes.js';
import { buildPlaylist } from './core/playlist.js';

const AVANCE = 0.3;         // les notes sont programmées 0,3 seconde d'avance : un ralentissement de l'écran ne s'entend pas
const PREPARE = 8;          // secondes de musique dont les sons doivent être prêts avant de partir
const enDb = (force) => 10 ** ((-11 * (1 - force)) / 20);

/** Les tuyaux, la boîte expressive et l'acoustique. Marche aussi hors temps réel, pour les tests. */
export class Organ {
  constructor(ctx, sounds) {
    this.ctx = ctx; this.sounds = sounds;
    // Compresseur : simple garde-fou, pour qu'un tutti ne sature pas les petits haut-parleurs.
    const garde = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 8, ratio: 8, attack: 0.004, release: 0.3 });
    this.out = new GainNode(ctx, { gain: 0.8 }); garde.connect(this.out).connect(ctx.destination);
    this.swell = new GainNode(ctx, { gain: 1 }); this.swell.connect(new GainNode(ctx, { gain: 0.85 })).connect(garde);
    const ir = churchImpulse(ctx.sampleRate), buf = new AudioBuffer({ numberOfChannels: 2, length: ir[0].length, sampleRate: ctx.sampleRate }); ir.forEach((x, c) => buf.copyToChannel(x, c));
    const nef = new ConvolverNode(ctx, { disableNormalization: true, buffer: buf });
    this.swell.connect(nef).connect(new GainNode(ctx, { gain: 0.5 })).connect(garde);
    // Comme dans un vrai buffet : do, ré, mi… d'un côté, do dièse, ré dièse… de l'autre.
    this.sides = [-0.4, 0.4, 0].map((pan) => { const p = new StereoPannerNode(ctx, { pan }); p.connect(this.swell); return p; });
  }
  force(f, when, vite = false) { if (vite) this.swell.gain.setValueAtTime(enDb(f), when); else this.swell.gain.setTargetAtTime(enDb(f), when, 0.07); }
  #son(e) {
    const s = this.sounds.get(e.id); if (s) return { s, rate: s.rate };
    // Son pas encore prêt : on prend le tuyau voisin le plus proche, transposé.
    const pre = e.id.slice(0, e.id.lastIndexOf('/') + 1); let best = null, d = 99;
    for (const [id, x] of this.sounds) if (id.startsWith(pre)) { const m = +id.slice(pre.length); if (Math.abs(m - e.midi) < d) { d = Math.abs(m - e.midi); best = { s: x, rate: (x.rate * hz(e.midi)) / hz(m) }; } }
    return best;
  }
  press(e, when) {
    const x = this.#son(e); if (!x) return null;
    const src = new AudioBufferSourceNode(this.ctx, { buffer: x.s.buffer, loop: true, loopStart: x.s.loopStart, loopEnd: x.s.loopEnd, playbackRate: x.rate }), gain = new GainNode(this.ctx, { gain: 1 });
    src.connect(gain).connect(this.sides[e.pied ? 2 : e.midi & 1]); src.start(when); src.onended = () => gain.disconnect();
    return { e, src, gain, when };
  }
  release(v, when, tau = v.e.midi < 48 ? 0.05 : 0.03) { v.gain.gain.setValueAtTime(1, when); v.gain.gain.setTargetAtTime(0, when, tau); v.src.stop(when + 9 * tau); }
  cut(v, now) { v.gain.gain.cancelScheduledValues(now); v.gain.gain.setTargetAtTime(0, now, 0.03); try { v.src.stop(now + 0.27); } catch { /* déjà arrêté */ } }
}

export class Player {
  constructor(score, { onEnd, onError }) { this.score = score; this.onEnd = onEnd; this.onError = onError; this.sounds = new Map(); this.voices = new Set(); this.active = false; this.loading = false; this.session = 0; }

  setPlaylist(tl, registration, parties) {
    const t = this.active ? this.tl.toQ(this.displayT(performance.now())) : null;
    this.tl = tl; this.registration = registration; this.pl = buildPlaylist(this.score, tl, registration, parties); this.tous = buildPlaylist(this.score, tl, registration).ids;
    if (this.active) { this.#order(tl.toSec(t)); this.seek(tl.toSec(t)); }
  }
  /** Fait taire ou rejouer une partie sans interrompre les autres. */
  setParts(parties) {
    if (!this.active) return;
    const th = this.t0 + (this.horizon - this.a0) * this.ratio, cle = (e) => `${e.on}/${e.id}`;
    this.pl = buildPlaylist(this.score, this.tl, this.registration, parties);
    const ev = this.pl.events, tenues = new Map(ev.filter((e) => e.on <= th && e.off > th).map((e) => [cle(e), e]));
    for (const v of this.voices) { const e = tenues.get(cle(v.e)); if (e) { v.e = e; tenues.delete(cle(e)); } else { this.organ.cut(v, this.ctx.currentTime); this.voices.delete(v); } }
    for (const e of tenues.values()) if (e.off > th + 0.15) this.#press(e, this.horizon);
    this.i = ev.findIndex((e) => e.on > th); if (this.i < 0) this.i = ev.length;
  }
  /** Demande les sons manquants, en commençant par ceux qui servent bientôt. */
  #order(t) {
    const ev = this.pl.events, i = Math.max(0, ev.findIndex((e) => e.off > t)), ids = [...new Set([...[...ev.slice(i), ...ev.slice(0, i)].map((e) => e.id), ...this.tous])].filter((id) => !this.sounds.has(id));
    if (!this.worker) {
      this.worker = new Worker(new URL('./organ-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data: d }) => { const buffer = new AudioBuffer({ length: d.data.length, sampleRate: this.ctx.sampleRate }); buffer.copyToChannel(d.data, 0); this.sounds.set(d.id, { buffer, loopStart: d.loopStart, loopEnd: d.loopEnd, rate: d.rate }); this.arrived?.(); };
      this.worker.onerror = (e) => { this.stop(); this.onError(`Le son n'a pas pu être préparé : ${e.message}`); };
    }
    this.worker.postMessage({ ids, sampleRate: this.ctx.sampleRate });
  }
  #ready(t) { return this.pl.events.every((e) => e.off < t || e.on > t + PREPARE * this.ratio || this.sounds.has(e.id)); }

  /** À appeler depuis un toucher : Android n'autorise le son qu'à ce moment-là. */
  async start(t, ratio) {
    const id = ++this.session; this.loading = true; this.ratio = ratio; clearTimeout(this.sleep);
    try {
      this.ctx ??= new AudioContext({ latencyHint: 'playback' }); this.organ ??= new Organ(this.ctx, this.sounds);
      await this.ctx.resume(); if (id !== this.session) return false;
      this.#order(t);
      while (!this.#ready(t)) { await new Promise((ok) => { this.arrived = ok; }); if (id !== this.session) return false; }
    } catch (e) { if (id === this.session) { this.loading = false; this.onError(`Le son ne démarre pas : ${e.message}`); } return false; }
    this.loading = false; this.active = true; this.seek(t); this.timer = setInterval(() => this.#tick(), 40);
    return true;
  }
  /** Se place à l'instant t (secondes au tempo de base) et reprend les notes déjà tenues à cet endroit. */
  seek(t) {
    const now = this.ctx.currentTime; for (const v of this.voices) this.organ.cut(v, now); this.voices.clear();
    this.a0 = now + 0.08; this.t0 = this.from = Math.min(Math.max(0, t), this.pl.duration); this.horizon = this.a0;
    this.organ.swell.gain.cancelScheduledValues(now); this.organ.force(this.pl.force(this.t0), now + 0.07);
    const ev = this.pl.events; this.i = ev.findIndex((e) => e.on >= t - 1e-4); if (this.i < 0) this.i = ev.length;
    for (let k = 0; k < this.i; k++) if (ev[k].off > t + 0.15) this.#press(ev[k], this.a0);
    this.#tick();
  }
  setRatio(r) { if (this.active) { this.t0 += (this.horizon - this.a0) * this.ratio; this.a0 = this.horizon; } this.ratio = r; }
  #at(t) { return this.a0 + (t - this.t0) / this.ratio; }
  #press(e, when) { const v = this.organ.press(e, when); if (v) this.voices.add(v); }
  #tick() {
    const now = this.ctx.currentTime, h = Math.max(this.horizon, now + AVANCE), th = this.t0 + (h - this.a0) * this.ratio, ev = this.pl.events;
    for (const v of this.voices) if (v.e.off <= th) { this.organ.release(v, Math.max(now, v.when + 0.03, this.#at(v.e.off))); this.voices.delete(v); }
    for (; this.i < ev.length && ev[this.i].on <= th; this.i++) {
      const e = ev[this.i], v = this.organ.press(e, Math.max(now, this.#at(e.on))); if (!v) continue;
      if (e.off <= th) this.organ.release(v, Math.max(v.when + 0.03, this.#at(e.off))); else this.voices.add(v);
    }
    this.organ.force(this.pl.force(th), h); this.horizon = h;
    if (this.displayT(performance.now()) >= this.pl.duration) { this.stop(); this.onEnd(); }
  }
  /** Instant du morceau qu'on entend en ce moment, retard des haut-parleurs compris. */
  displayT(now) {
    const s = this.ctx.getOutputTimestamp?.(), a = s?.performanceTime > 0 ? s.contextTime + Math.min(0.2, Math.max(0, (now - s.performanceTime) / 1000)) : this.ctx.currentTime - (this.ctx.outputLatency || 0);
    return Math.min(this.pl.duration, Math.max(this.from, this.t0 + (a - this.a0) * this.ratio));
  }
  stop() {
    this.session++; this.active = this.loading = false; clearInterval(this.timer); if (!this.ctx) return;
    const now = this.ctx.currentTime; for (const v of this.voices) this.organ.cut(v, now); this.voices.clear();
    clearTimeout(this.sleep); this.sleep = setTimeout(() => this.ctx?.suspend(), 4000);   // le temps que la résonance s'éteigne
  }
  dispose() { this.stop(); clearTimeout(this.sleep); this.worker?.terminate(); this.ctx?.close().catch(() => {}); this.ctx = null; this.sounds.clear(); }
}
