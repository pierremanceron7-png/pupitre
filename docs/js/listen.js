// Mode 2 côté page : ouvre le micro et reçoit la position calculée par listen-worker.js.
import { gateDb } from './core/tracker.js';
import { buildTimeline } from './core/timeline.js';

export class Listener {
  constructor(score, { onUpdate, onError }) {
    this.score = score; this.tl = buildTimeline(score); this.onUpdate = onUpdate; this.onError = onError; this.active = false; this.session = 0;
    this.worker = new Worker(new URL('./listen-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => { if (!this.active) return; this.last = data.u; this.at = performance.now(); this.onUpdate(data.u); };
    this.worker.onerror = (e) => this.onError(`Le suivi s'est arrêté : ${e.message}`);
    this.worker.postMessage({ type: 'score', score });
  }

  async start(q, { sensitivity, speed }) {
    const id = ++this.session;
    if (!navigator.mediaDevices?.getUserMedia) { this.onError('Le micro demande une adresse en https.'); return false; }
    try {
      // Sans traitement : l'annulation d'écho et la réduction de bruit détruisent le son de l'orgue.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      if (id !== this.session) { stream.getTracks().forEach((t) => t.stop()); return false; }
      this.stream = stream;
      this.ctx = new AudioContext();
      await this.ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url));
      if (id !== this.session) { this.#close(); return false; }
      await this.ctx.resume();
      const node = new AudioWorkletNode(this.ctx, 'micro', { numberOfInputs: 1, numberOfOutputs: 1 }), mute = new GainNode(this.ctx, { gain: 0 }), ch = new MessageChannel();
      node.port.postMessage(ch.port1, [ch.port1]);
      this.worker.postMessage({ type: 'start', q, sensitivity, speed, sampleRate: this.ctx.sampleRate, port: ch.port2 }, [ch.port2]);
      this.ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(this.ctx.destination);
      stream.getAudioTracks()[0].onended = () => { if (this.active) this.onError('Le micro a été coupé. Touchez « Écouter » pour reprendre.'); };
      this.last = { t: this.tl.toSec(q), v: 0 }; this.at = performance.now(); this.active = true;
      return true;
    } catch (e) {
      this.#close();
      this.onError({ NotAllowedError: 'Micro refusé. Autorisez-le : cadenas ou icône à gauche de l\'adresse, puis Autorisations, Micro.', NotFoundError: 'Aucun micro trouvé.', NotReadableError: 'Le micro est utilisé par une autre application.' }[e.name] ?? `Micro indisponible : ${e.message}`);
      return false;
    }
  }
  #close() { this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.stream = null; this.ctx?.close().catch(() => {}); this.ctx = null; }
  stop() { this.session++; this.active = false; this.worker.postMessage({ type: 'stop' }); this.#close(); }
  dispose() { this.stop(); this.worker.terminate(); }
  relocate(q, endQ) { this.last = { t: this.tl.toSec(q), v: 0 }; this.at = performance.now(); this.worker.postMessage({ type: 'relocate', q, endQ }); }
  setSensitivity(s) { this.worker.postMessage({ type: 'gate', gate: gateDb(s) }); }
  /** Position à afficher maintenant, prolongée entre deux mesures du suivi. */
  displayQ(now) { return this.tl.toQ(this.last.t + this.last.v * Math.min(0.15, Math.max(0, now - this.at) / 1000)); }
}
