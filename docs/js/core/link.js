// Relie un PDF au MusicXML du même morceau : quelle mesure du fichier est où sur quelle page.
// Le PDF peut contenir d'autres morceaux avant ou après : on retrouve le bon passage par ses notes.
import { matchMeasure } from './sheet.js';

/** Attaques dessinées de chaque mesure : [[{ q, heads }]]. */
export function onsetsOf(score) {
  const M = score.measures.map(() => new Map());
  for (const d of score.drawn) if (d.pos !== null) { if (!M[d.mi].has(d.q)) M[d.mi].set(d.q, { q: d.q, heads: [] }); M[d.mi].get(d.q).heads.push({ staff: d.staff, pos: d.pos, creuse: d.creuse }); }
  return M.map((m) => [...m.values()].sort((a, b) => a.q - b.q));
}
/** Positions du curseur dans chaque mesure : toutes les attaques et tous les silences, comme dans la partition gravée. */
export function placesOf(score) { const M = score.measures.map(() => new Set()); for (const d of score.drawn) M[d.mi].add(d.q); return M.map((s) => [...s].sort((a, b) => a - b)); }

const POIDS = 12, r1 = (v) => Math.round(v * 10) / 10;

/**
 * pages : [{ n: numéro dans le PDF, img, sys: lignes lues par readPage, h, boite, coupes }].
 * Rend null si le morceau n'y est pas, sinon { note, w, pages, mesures } prêt à être enregistré.
 */
export function linkScore(score, pages, { seuil = 0.6 } = {}) {
  const on = onsetsOf(score), N = on.length, P = [];
  pages.forEach((pg, p) => pg.sys.forEach((s, si) => { if (s.staves.length === score.staves) for (const b of s.bars) P.push({ p, si, pg, s, b, memo: (pg.memo ??= new Map()).get(`${si}/${b[0]}`) ?? pg.memo.set(`${si}/${b[0]}`, new Map()).get(`${si}/${b[0]}`) }); }));
  if (!P.length) return null;
  const vu = new Map(), essai = (p, x) => { const k = p * 4096 + x; let r = vu.get(k); if (!r) vu.set(k, r = matchMeasure(P[p].pg.img, P[p].s, P[p].b, on[x], P[p].memo)); return r; };
  // 1. Décalage : quelques mesures bien garnies d'abord, puis toutes pour les meilleurs candidats.
  const moyenne = (o, X) => { let a = 0, n = 0; for (const x of X) { const k = Math.min(POIDS, on[x].length ? on[x].reduce((s, t) => s + t.heads.length, 0) : 0); n += k; if (o + x >= 0 && o + x < P.length) a += essai(o + x, x).note * k; } return n ? a / n : 0; };
  const garnies = on.map((_, x) => x).filter((x) => on[x].length), X = Array.from({ length: Math.min(6, garnies.length) }, (_, i) => garnies[Math.floor(((i + 0.5) * garnies.length) / Math.min(6, garnies.length))]);
  let C = []; for (let o = -Math.floor(N / 3); o <= P.length - Math.ceil((2 * N) / 3); o++) C.push([moyenne(o, X), o]);
  C.sort((a, b) => b[0] - a[0]); C = C.slice(0, 12).map(([, o]) => [moyenne(o, garnies), o]).sort((a, b) => b[0] - a[0]);
  if (!C.length || C[0][0] < seuil * 0.5) return null;
  const o0 = C[0][1], B = 6;
  // 2. Alignement fin autour de ce décalage : tolère une barre de mesure en trop ou manquée dans l'image.
  const gain = (r) => Math.min(POIDS, r.n) * (r.note - 0.3), D = Array.from({ length: N + 1 }, () => new Map()); D[0] = new Map(); for (let p = o0 - B; p <= o0 + B; p++) if (p >= 0 && p <= P.length) D[0].set(p, { v: 0 });
  const fusion = new Map(), deux = (p, x) => { const k = p * 4096 + x; if (!fusion.has(k)) { const a = P[p], b = P[p + 1]; fusion.set(k, a.p === b.p && a.si === b.si ? matchMeasure(a.pg.img, a.s, [a.b[0], b.b[1]], on[x]) : null); } return fusion.get(k); };
  for (let x = 0; x < N; x++) for (let p = Math.max(0, x + o0 - B); p <= Math.min(P.length, x + o0 + B); p++) {
    const de = D[x].get(p); if (!de) continue;
    const va = (nx, np, v, pas) => { const c = D[nx].get(np); if (!c || v > c.v) D[nx].set(np, { v, de: [x, p], pas }); };
    if (p < P.length) { const r = essai(p, x); va(x + 1, p + 1, de.v + gain(r), { x, p, b: P[p].b, r }); if (r.note < 0.9 && p + 1 < P.length) { const d = deux(p, x); if (d) va(x + 1, p + 2, de.v + gain(d) - 3, { x, p, b: [P[p].b[0], P[p + 1].b[1]], r: d }); } }
    va(x + 1, p, de.v - 6, null);                                                     // mesure absente du PDF
    if (p < P.length) { const c = D[x].get(p + 1); if (!c || de.v - 6 > c.v) D[x].set(p + 1, { v: de.v - 6, de: [x, p], pas: null }); }   // mesure du PDF en trop
  }
  let fin = null; for (const [p, c] of D[N]) if (!fin || c.v > fin.c.v) fin = { c, p }; if (!fin) return null;
  const choix = new Array(N).fill(null); for (let x = N, p = fin.p; ;) { const c = D[x].get(p); if (!c?.de) break; if (c.pas) choix[c.pas.x] = c.pas; [x, p] = c.de; }
  // 3. Bilan et mise en forme.
  let a = 0, n = 0, trouvees = 0; choix.forEach((c, x) => { const k = Math.min(POIDS, on[x].reduce((s, t) => s + t.heads.length, 0)); n += k; if (c) { trouvees++; a += c.r.note * k; } });
  const note = n ? a / n : 0; if (note < seuil || trouvees < 0.8 * N) return null;
  const Q = placesOf(score), utiles = [...new Set(choix.filter(Boolean).map((c) => P[c.p].p))].sort((i, j) => i - j), w = pages[0].img.w;
  const mesures = choix.map((c, x) => {
    if (!c) return null; const { p, si, s } = P[c.p], e = s.staves[0].e, [x0, x1] = c.b, m = score.measures[x];
    const sur = new Map(); if (c.r.note >= 0.5) on[x].forEach((o, k) => sur.set(o.q, c.r.xs[k]));
    // Silences et mesures non reconnues : place proportionnelle entre les repères sûrs.
    const deb = x0 + (c.b[0] <= s.bars[0][0] + 1 ? 6 : 1.8) * e, R = [[m.startQ, sur.size ? Math.min(deb, ...sur.values()) : deb], ...[...sur].sort((i, j) => i[0] - j[0]), [m.startQ + m.lenQ, x1 - 0.5 * e]];
    const pts = Q[x].map((q) => { if (sur.has(q)) return sur.get(q); let i = 0; while (i < R.length - 2 && R[i + 1][0] <= q) i++; const [qa, xa] = R[i], [qb, xb] = R[i + 1]; return qb > qa ? xa + ((xb - xa) * (q - qa)) / (qb - qa) : xa; });
    for (let i = 1; i < pts.length; i++) pts[i] = Math.max(pts[i], pts[i - 1] + 0.5);
    return { p: utiles.indexOf(p), s: si, x0: r1(x0), x1: r1(x1), pts: pts.map(r1), note: Math.round(c.r.note * 100) };
  });
  return { version: 1, note: Math.round(note * 100), w, pages: utiles.map((p) => ({ n: pages[p].n, h: pages[p].img.h, boite: pages[p].boite, coupes: pages[p].coupes, sys: pages[p].sys.map((s) => s.staves.map((t) => [r1(t.y0), r1(t.y1)])) })), mesures };
}

/** Bords de l'encre et meilleurs endroits où couper la page entre deux lignes de musique. */
export function pageLayout({ data, w, h }, sys, seuil = 215) {
  const enc = new Int32Array(h); let x0 = w, x1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) if (data[o + x] < seuil) { enc[y]++; if (x < x0) x0 = x; if (x > x1) x1 = x; }
  let y0 = 0, y1 = h - 1; while (y0 < h && !enc[y0]) y0++; while (y1 > y0 && !enc[y1]) y1--;
  const coupes = []; for (let i = 1; i < sys.length; i++) {
    const a = Math.ceil(sys[i - 1].staves.at(-1).y1) + 2, b = Math.floor(sys[i].staves[0].y0) - 2; let min = Infinity; for (let y = a; y < b; y++) min = Math.min(min, enc[y]);
    // Au milieu de la plus large bande blanche (ou la moins encrée).
    let best = (a + b) / 2, long = 0; for (let y = a, d = -1; y <= b; y++) { if (y < b && enc[y] <= min) { if (d < 0) d = y; } else if (d >= 0) { if (y - d > long) { long = y - d; best = (d + y) / 2; } d = -1; } } coupes.push(Math.round(best));
  }
  return { boite: [x0, y0, x1 + 1, y1 + 1], coupes };
}
