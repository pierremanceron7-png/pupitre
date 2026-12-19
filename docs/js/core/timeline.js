// Correspondance entre position dans la partition (noires) et temps (secondes),
// au tempo de base : changements de tempo, ralentis, points d'orgue compris.
// Le tempo choisi par le musicien est un simple multiplicateur par-dessus.

export const DEFAULT_BPM = 60;
const STEP_Q = 0.25;      // finesse des ralentis
const RIT_END = 0.55;     // tempo atteint à la fin d'un ralenti
const ACCEL_END = 1.35;
const MAX_RAMP_MEASURES = 4;

/** Valeurs proposées dans les réglages : allongement d'une note sous point d'orgue. */
export const FERMATA = { court: 1.3, normal: 1.6, long: 2.2 };

export function buildTimeline(score, { fermata = FERMATA.normal } = {}) {
  const first = score.marks.find((m) => m.kind === 'bpm');
  const baseBpm = first ? first.bpm : DEFAULT_BPM;
  const ends = score.fermatas.map((f) => f.q + f.dur);

  // Points de rupture : tempos, début et fin de rampes, points d'orgue.
  const ramps = [];
  const bpms = [{ q: 0, bpm: baseBpm }];
  score.marks.forEach((m) => {
    if (m.kind === 'bpm') bpms.push({ q: m.q, bpm: m.bpm });
    else if (m.kind === 'atempo') bpms.push({ q: m.q, back: true });
    else {
      const next = score.marks.find((x) => x.q > m.q + 1e-6);
      const fer = score.fermatas.find((f) => f.q > m.q + 1e-6);
      const start = score.measures.findIndex((x) => x.startQ + x.lenQ > m.q + 1e-6);
      const cap = score.measures[Math.min(score.measures.length - 1, start + MAX_RAMP_MEASURES - 1)];
      const q1 = Math.min(next ? next.q : Infinity, fer ? fer.q : Infinity, cap.startQ + cap.lenQ);
      // Un ralenti qui mène à un point d'orgue garde son tempo lent pendant le point d'orgue.
      const hold = fer && Math.abs(fer.q - q1) < 1e-6 ? fer.q + fer.dur : q1;
      ramps.push({ q0: m.q, q1, hold, end: m.kind === 'rit' ? RIT_END : ACCEL_END });
    }
  });
  bpms.sort((a, b) => a.q - b.q);
  let cur = baseBpm;
  for (const b of bpms) { if (b.back) b.bpm = baseBpm; cur = b.bpm; }

  const cuts = new Set([0, score.lengthQ]);
  bpms.forEach((b) => cuts.add(b.q));
  ramps.forEach((r) => { for (let q = r.q0; q < r.q1; q += STEP_Q) cuts.add(q); cuts.add(r.q1); cuts.add(r.hold); });
  score.fermatas.forEach((f, i) => { cuts.add(f.q); cuts.add(Math.min(ends[i], score.lengthQ)); });
  const qs = [...cuts].filter((q) => q >= 0 && q <= score.lengthQ).sort((a, b) => a - b).filter((q, i, a) => !i || q - a[i - 1] > 1e-6);

  const Q = Float64Array.from(qs), T = new Float64Array(qs.length);
  for (let i = 1; i < Q.length; i++) {
    const mid = (Q[i - 1] + Q[i]) / 2, dq = Q[i] - Q[i - 1];
    let bpm = baseBpm;
    for (const b of bpms) if (b.q <= mid) bpm = b.bpm;
    for (const r of ramps) if (mid >= r.q0 && mid < r.hold) bpm *= 1 + (r.end - 1) * Math.min(1, (mid - r.q0) / (r.q1 - r.q0));
    let dt = (dq * 60) / bpm;
    for (const f of score.fermatas) {
      if (mid < f.q || mid >= f.q + f.dur) continue;
      // Au moins un temps de plus, réparti sur la durée de la note.
      const extra = Math.max((fermata - 1) * f.dur, fermata > 1 ? 1 : 0);
      dt += (dq / f.dur) * extra * (60 / baseBpm);
      break;
    }
    T[i] = T[i - 1] + dt;
  }

  const interp = (X, Y, x) => {
    if (x <= X[0]) return Y[0];
    const n = X.length - 1;
    if (x >= X[n]) return Y[n];
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; }
    return Y[lo] + ((Y[hi] - Y[lo]) * (x - X[lo])) / (X[hi] - X[lo]);
  };
  return {
    baseBpm,
    duration: T[T.length - 1],
    toSec: (q) => interp(Q, T, q),
    toQ: (t) => interp(T, Q, t),
  };
}
