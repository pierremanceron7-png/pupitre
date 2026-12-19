// Regroupe le son du micro par paquets et le transmet directement au suivi.
registerProcessor('micro', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1920); this.n = 0; this.port.onmessage = (e) => { this.out = e.data; }; }
  process([input]) {
    const x = input[0];
    if (x && this.out) for (let i = 0; i < x.length; i++) {
      this.buf[this.n++] = x[i];
      if (this.n === this.buf.length) { this.out.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(1920); this.n = 0; }
    }
    return true;
  }
});
