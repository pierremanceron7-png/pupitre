// Force du jeu au fil du morceau (0 = pianissimo, 1 = tutti), lue dans la partition :
// nuances (p, mf, ff…), soufflets, et indications de registration écrites en toutes lettres.
export const NUANCE = { pppp: 0, ppp: 0.05, pp: 0.15, p: 0.3, mp: 0.42, mf: 0.55, f: 0.7, ff: 0.88, fff: 1, ffff: 1, fp: 0.3, sfp: 0.3 };
const NEUTRE = 0.6;

/** Force indiquée par un texte ; null s'il n'en dit rien. `avant` : force en cours. */
export function wordsLoudness(texte, avant) {
  const t = texte.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').trim();
  if (/\btutti\b|grand choeur/.test(t)) return 1;
  const n = /(?:^|[\s·,;(])(p{2,4}|mp|mf|f{1,4}|p)(?=$|[\s·,;)])/.exec(t); if (n) return NUANCE[n[1]];
  if (/boite (?:bien )?fermee/.test(t)) return 0.2;
  if (/\bseule?s?\b/.test(t)) return 0.5;
  if (/\brecit\b/.test(t) && !/grand orgue/.test(t)) return 0.32;
  if (/\bgrand orgue\b/.test(t)) return 0.75;
  if (/^\+/.test(t)) return Math.min(1, avant + 0.04);
  if (/^[-–−]\s|\boter\b/.test(t)) return Math.max(0.1, avant - 0.12);
  return null;
}
const sens = (t) => (/\b(cresc|crescendo)\b/i.test(t) ? 1 : /\b(dim|diminuendo|decresc|decrescendo)\b/i.test(t) ? -1 : 0);

/** Rend force(q). */
export function buildLoudness(score) {
  const pts = [];                                   // paliers { q, v } et pentes { q, jusque, dir }
  // Une nuance propre à la pédale ne commande pas les mains.
  const parQ = new Map(), pedale = score.staves >= 3 ? score.staves - 1 : -1, aux = (m) => m.staff !== pedale, mains = (score.nuances ?? []).some(aux) ? score.nuances.filter(aux) : score.nuances ?? [];
  for (const m of mains) { if (!parQ.has(m.q)) parQ.set(m.q, []); parQ.get(m.q).push(m); }
  let v = null; const rampes = []; let ouverte = null;
  for (const [q, ms] of [...parQ].sort((a, b) => a[0] - b[0])) {
    let x = null;
    for (const m of ms) {
      if (m.kind === 'dyn' && NUANCE[m.value] !== undefined) x = Math.max(x ?? 0, NUANCE[m.value]);
      else if (m.kind === 'words') { const w = wordsLoudness(m.value, x ?? v ?? NEUTRE); if (w !== null) x = Math.max(x ?? 0, w); }
    }
    for (const m of ms) if (m.kind === 'wedge' && m.value === 'stop' && ouverte) { ouverte.q1 = q; ouverte = null; }
    if (x !== null) { if (ouverte) { ouverte.q1 = q; ouverte = null; } pts.push({ q, v: x }); v = x; }
    for (const m of ms) {
      const dir = m.kind === 'wedge' ? { crescendo: 1, diminuendo: -1 }[m.value] : m.kind === 'words' && x === null ? sens(m.value) : 0;
      if (dir && !ouverte) rampes.push((ouverte = { q0: q, q1: null, dir }));
    }
  }
  const n4 = (q) => { const i = score.measures.findIndex((m) => m.startQ + m.lenQ > q + 1e-6), m = score.measures[Math.min(score.measures.length - 1, Math.max(0, i) + 3)]; return m.startQ + m.lenQ; };
  // Une pente va vers la nuance écrite juste après si elle est dans le bon sens, sinon d'un cran.
  const etapes = [{ q: 0, v: pts[0]?.q < 1e-6 ? pts[0].v : pts[0]?.v ?? NEUTRE }];
  const evts = [...pts.map((p) => ({ ...p, t: 0 })), ...rampes.map((r) => ({ q: r.q0, r, t: 1 }))].sort((a, b) => a.q - b.q || a.t - b.t);
  for (const e of evts) {
    const cur = etapes[etapes.length - 1].v;
    if (e.t === 0) { etapes.push({ q: e.q, v: cur }, { q: e.q, v: e.v }); continue; }
    const suiv = pts.find((p) => p.q > e.q + 1e-6), q1 = Math.min(e.r.q1 ?? n4(e.q), suiv?.q ?? Infinity, score.lengthQ);
    const proche = suiv && suiv.q - q1 <= 4.01 && Math.sign(suiv.v - cur) === e.r.dir, but = proche ? suiv.v : Math.min(1, Math.max(0.1, cur + 0.2 * e.r.dir));
    etapes.push({ q: e.q, v: cur }, { q: q1, v: but });
  }
  etapes.sort((a, b) => a.q - b.q);
  return (q) => {
    let i = 0; while (i + 1 < etapes.length && etapes[i + 1].q <= q + 1e-6) i++;
    const a = etapes[i], b = etapes[i + 1];
    return !b || b.q - a.q < 1e-6 ? a.v : a.v + ((b.v - a.v) * (q - a.q)) / (b.q - a.q);
  };
}
