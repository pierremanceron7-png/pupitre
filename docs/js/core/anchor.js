// Accroche une annotation à la musique plutôt qu'à l'écran : elle suit sa note
// quand on change la taille, l'orientation ou la mise en page.
// Une ancre = { m: mesure, u: place entre les notes de la mesure, s: portée, d: hauteur en interlignes }.

const r3 = (v) => Math.round(v * 1000) / 1000;
/** Repères horizontaux d'une mesure : barre, notes, barre. Leur nombre ne dépend pas de la mise en page. */
function reperes(m) { const X = [m.x0]; for (const [, x] of m.points) X.push(Math.max(X[X.length - 1] + 0.01, x)); X.push(Math.max(X[X.length - 1] + 0.01, m.x1)); return X; }
const interligne = (st) => (st.y1 - st.y0) / 4;
const ecart = (v, a, b) => (v < a ? a - v : v > b ? v - b : 0);

/** Position à l'écran → ancre. geo : { measures: Map, systems }. */
export function toAnchor(geo, x, y) {
  let sys = 0; geo.systems.forEach((s, i) => { if (ecart(y, s.y0, s.y1) < ecart(y, geo.systems[sys].y0, geo.systems[sys].y1)) sys = i; });
  let mi = -1, best = Infinity; for (const [i, m] of geo.measures) if (m.sys === sys && ecart(x, m.x0, m.x1) < best) { best = ecart(x, m.x0, m.x1); mi = i; }
  if (mi < 0) return null;
  const m = geo.measures.get(mi); let s = 0; m.staves.forEach((st, i) => { if (ecart(y, st.y0, st.y1) < ecart(y, m.staves[s].y0, m.staves[s].y1)) s = i; });
  const st = m.staves[s], e = interligne(st), X = reperes(m), n = X.length - 1; let u;
  if (x <= X[0]) u = (x - X[0]) / e; else if (x >= X[n]) u = n + (x - X[n]) / e;
  else { let k = 0; while (k < n - 1 && x >= X[k + 1]) k++; u = k + (x - X[k]) / (X[k + 1] - X[k]); }
  return { m: mi, u: r3(u), s, d: r3((y - st.y0) / e) };
}
/** Ancre → { x, y, e: interligne, sys }, ou null si la mesure n'est pas sur cette page. */
export function fromAnchor(geo, a) {
  const m = geo.measures.get(a.m); if (!m) return null;
  const st = m.staves[Math.min(a.s, m.staves.length - 1)], e = interligne(st), X = reperes(m), n = X.length - 1;
  const x = a.u <= 0 ? X[0] + a.u * e : a.u >= n ? X[n] + (a.u - n) * e : X[Math.floor(a.u)] + (a.u - Math.floor(a.u)) * (X[Math.floor(a.u) + 1] - X[Math.floor(a.u)]);
  return { x, y: st.y0 + a.d * e, e, sys: m.sys };
}

/** Ajoute des points pour qu'aucun écart ne dépasse `pas` : un geste rapide ne laisse pas de trou quand la ligne est coupée ailleurs. */
const serrer = (pts, pas) => pts.flatMap((p, i) => { if (!i) return [p]; const a = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / pas)); return Array.from({ length: n }, (_, k) => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]); });

/**
 * Trait dessiné (points à l'écran) → élément enregistrable.
 * Petit trait (chiffre, cercle, mot) : forme rigide autour d'une seule ancre. `suite` : ancre du trait précédent, pour garder une écriture d'un bloc.
 * Long trait (soufflet, surlignage) : chaque point suit sa propre mesure.
 */
export function strokeItem(geo, pts, { suite = null } = {}) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const a = suite ?? toAnchor(geo, (x0 + x1) / 2, (y0 + y1) / 2); if (!a) return null;
  const m = geo.measures.get(a.m), mesures = new Set(pts.map((p) => toAnchor(geo, ...p).m));
  if (!suite && mesures.size > 1 && x1 - x0 > 0.6 * (m.x1 - m.x0)) return { q: serrer(pts, 8).map((p) => { const b = toAnchor(geo, ...p); return [b.m, b.u, b.s, b.d]; }) };
  const o = fromAnchor(geo, a); return { a, p: pts.flatMap(([x, y]) => [r3((x - o.x) / o.e), r3((y - o.y) / o.e)]) };
}
/** Élément → { e, morceaux: [[x, y]…][] } sur cette page (vide si rien n'y tombe). */
export function strokePoints(geo, it) {
  if (it.a) { const o = fromAnchor(geo, it.a); if (!o) return { e: 0, morceaux: [] }; const L = []; for (let i = 0; i < it.p.length; i += 2) L.push([o.x + it.p[i] * o.e, o.y + it.p[i + 1] * o.e]); return { e: o.e, morceaux: [L] }; }
  const morceaux = []; let L = null, sys = -1, e = 0;
  for (const [m, u, s, d] of it.q) { const o = fromAnchor(geo, { m, u, s, d }); if (!o) { L = null; continue; } if (!L || o.sys !== sys) { L = []; morceaux.push(L); sys = o.sys; } e = o.e; L.push([o.x, o.y]); }
  return { e, morceaux };
}
