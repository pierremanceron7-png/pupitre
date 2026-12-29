// Lit une page de partition en image : portées, lignes (systèmes), mesures, puis têtes de notes.
// Sert à afficher le PDF d'origine tel quel tout en sachant où se trouve chaque note du MusicXML.
// Entrée : image en gris { data: Uint8Array, w, h }. Rien n'est modifié, tout se passe sur l'appareil.

const NOIR = 190;   // plus sombre que cela = encre (les lignes fines sont grises, adoucies par le rendu)
const milieu = (L) => { const s = [...L].sort((a, b) => a - b); return s[s.length >> 1]; };

/** Lignes horizontales longues : [{ y, x0, x1 }]. */
function lignes({ data, w, h }) {
  const out = []; let g = null;
  for (let y = 0; y < h; y++) {
    let best = 0, bx = 0, deb = -1, fin = -9; const o = y * w;
    for (let x = 0; x < w; x++) if (data[o + x] < NOIR) { if (x - fin > 4) deb = x; fin = x; if (x - deb > best) { best = x - deb; bx = deb; } }
    if (best < w * 0.22) { g = null; continue; }
    if (!g) out.push(g = { ys: [], x0: bx, x1: bx + best, l: 0 });
    g.ys.push(y); if (best > g.l) { g.l = best; g.x0 = bx; g.x1 = bx + best; }
  }
  return out.filter((k) => k.ys.length < h / 120).map((k) => ({ y: (k.ys[0] + k.ys[k.ys.length - 1]) / 2, x0: k.x0, x1: k.x1 }));
}
/** Cinq lignes à égale distance = une portée { y0, y1, x0, x1, e: interligne }. */
function portees(L, h) {
  const out = []; let i = 0;
  while (i < L.length) {
    let ok = null;
    for (let j = i + 1; j < L.length && !ok; j++) {
      const e = L[j].y - L[i].y; if (e < 4) continue; if (e > h / 40) break;
      // Un soufflet ou un crochet placé juste au-dessus n'a pas la même longueur que la portée.
      const pareil = (l) => Math.abs(l.x0 - L[i].x0) < 3 * e && Math.abs(l.x1 - L[i].x1) < 3 * e; if (!pareil(L[j])) continue;
      const s = [i, j]; for (let k = 2; k < 5; k++) { const u = L[s[k - 1]].y, d = (u - L[i].y) / (k - 1), c = L.findIndex((l, n) => n > s[k - 1] && pareil(l) && Math.abs(l.y - u - d) < Math.max(1.6, 0.14 * e)); if (c < 0) break; s.push(c); }
      if (s.length === 5) ok = s;
    }
    if (!ok) { i++; continue; }
    const k = ok.map((n) => L[n]); out.push({ y0: k[0].y, y1: k[4].y, x0: Math.round(milieu(k.map((l) => l.x0))), x1: Math.round(milieu(k.map((l) => l.x1))), e: (k[4].y - k[0].y) / 4 }); i = ok[4] + 1;
  }
  return out;
}

/** Page → [{ staves, bars: [x0, x1][] }] : une entrée par ligne de musique. nb : portées attendues par ligne. */
export function readPage(img, nb = 0) {
  const { data, w } = img, encre = (x, y) => x >= 0 && x < w && y >= 0 && y < img.h && data[Math.round(y) * w + Math.round(x)] < NOIR;
  const P = portees(lignes(img), img.h), sys = [];
  const plein = (x, a, b, seuil) => { let n = 0, t = 0; for (let y = Math.ceil(a); y <= b; y++) { t++; if (encre(x, y) || encre(x - 1, y) || encre(x + 1, y)) n++; } return t && n / t >= seuil; };
  for (const p of P) {
    const s = sys[sys.length - 1], q = s?.[s.length - 1]; let lie = false;
    if (q && p.y0 - q.y1 < 30 * p.e) for (let d = -4; d <= 4 && !lie; d++) lie = plein(Math.max(p.x0, q.x0) + d, q.y1, p.y0, 0.96);
    if (lie) s.push(p); else sys.push([p]);
  }
  // Lignes de début absentes ou effacées : on regroupe par le nombre de portées attendu.
  const L = nb > 1 && sys.every((s) => s.length === 1) && P.length % nb === 0 ? Array.from({ length: P.length / nb }, (_, i) => P.slice(i * nb, i * nb + nb)) : sys;
  return L.map((staves) => {
    const e = staves[0].e, x0 = Math.max(...staves.map((p) => p.x0)), x1 = Math.min(...staves.map((p) => p.x1)), G = [];
    for (let x = x0 - 2; x <= x1 + 2; x++) if (staves.every((p) => plein(x, p.y0, p.y1, 0.97))) { const g = G[G.length - 1]; if (g && x - g[1] <= 1) g[1] = x; else G.push([x, x]); }
    // Une barre est nue : pas de tête de note collée de part et d'autre, contrairement à une hampe.
    // De chaque côté d'une barre : rien, ou les deux points d'une reprise. Une liaison la traverse (même encre des deux côtés).
    const cote = (p, x) => [0, 1, 2, 3].map((k) => +encre(x, p.y0 + (k + 0.5) * p.e)).join('');
    const barres = G.filter(([a, b]) => {
      let nues = 0, louches = 0; for (const p of staves) { const g = cote(p, a - 0.45 * e), d = cote(p, b + 0.45 * e); if ([g, d].every((t) => t === '0000' || t === '0110')) nues++; else if (g !== d) louches++; }
      return nues > 0 && louches <= (staves.length > 2 ? 1 : 0);
    });
    const B = []; for (const [a, b] of barres) { const g = B[B.length - 1]; if (g && a - g[1] < 1.3 * e) g[1] = b; else B.push([a, b]); }
    if (B.length && B[0][0] - x0 < 2 * e) B.shift();
    const bars = []; let d = x0; for (const [, b] of B) { bars.push([d, b]); d = b; } if (x1 - d > 8 * e) bars.push([d, x1]);
    return { staves, bars };
  });
}

/* ---------- Têtes de notes ---------- */

const PLEIN = [], TOUR = [], RONDE = [];
for (const [r, n] of [[0, 1], [0.5, 5], [1, 8]]) for (let k = 0; k < n; k++) PLEIN.push([0.4 * r * Math.cos((2 * Math.PI * k) / n), 0.27 * r * Math.sin((2 * Math.PI * k) / n)]);
for (let k = 0; k < 12; k++) { const c = Math.cos((2 * Math.PI * k) / 12), d = Math.sin((2 * Math.PI * k) / 12); TOUR.push([0.52 * c, 0.38 * d]); RONDE.push([0.7 * c, 0.38 * d]); }

/** Ressemblance (0 à 1) entre l'encre autour de (x, y) et une tête de note. */
function tete(img, x, y, e, creuse) {
  const { data, w, h } = img, noir = (dx, dy) => { const X = Math.round(x + dx * e), Y = Math.round(y + dy * e); return X >= 0 && X < w && Y >= 0 && Y < h && data[Y * w + X] < NOIR ? 1 : 0; };
  let n = 0; const forme = creuse === 2 ? RONDE : creuse ? TOUR : PLEIN; for (const [a, b] of forme) n += noir(a, b); n /= forme.length;
  // Une barre de croches est noire bien au-delà d'une tête.
  if (!creuse) return n - 0.35 * noir(-0.95, 0) * noir(0.95, 0) * noir(-0.8, 0.3) * noir(0.8, 0.3) * noir(0.8, -0.3) * noir(-0.8, -0.3);
  return n - 0.3 * noir(0, 0.05) * noir(0.1, -0.05) * noir(-0.1, 0.05);
}

/**
 * Cherche dans une mesure du PDF les notes attendues d'une mesure du MusicXML.
 * onsets : [{ q, heads: [{ staff, pos, creuse }] }] dans l'ordre. memo : Map propre à cette mesure du PDF, réutilisée d'un essai à l'autre.
 * Rend { note: part de notes retrouvées, xs: x de chaque attaque }.
 */
export function matchMeasure(img, sys, [x0, x1], onsets, memo = new Map()) {
  const e = sys.staves[0].e, pas = Math.max(1, e / 6), a = x0 + 0.8 * e, N = Math.max(1, Math.floor((x1 - 0.6 * e - a) / pas)), K = onsets.length;
  if (!K) return { note: 1, xs: [], n: 0 };
  const saut = Math.max(1, Math.round((0.7 * e) / pas)), T = [], S = [];
  for (const o of onsets) {
    const t = o.heads.map((k) => { const c = k.staff * 1000 + k.pos * 3 + k.creuse; if (memo.has(c)) return memo.get(c); const p = sys.staves[Math.min(k.staff, sys.staves.length - 1)], y = p.y1 - (k.pos * p.e) / 2, v = new Float32Array(N); for (let i = 0; i < N; i++) v[i] = tete(img, a + i * pas, y, p.e, k.creuse); memo.set(c, v); return v; });
    const s = new Float32Array(N); for (const v of t) for (let i = 0; i < N; i++) s[i] += Math.max(v[i], (v[i - 1] ?? 0) * 0.98, (v[i + 1] ?? 0) * 0.98) - 0.5; T.push(t); S.push(s);
  }
  // Programmation dynamique : une abscisse par attaque, de gauche à droite.
  const D = [], R = []; let best = null;
  for (let k = 0; k < K; k++) {
    const d = new Float32Array(N).fill(-1e9), r = new Int32Array(N).fill(-1); let m = -1e9, mi = -1;
    for (let i = 0; i < N; i++) {
      if (k) { const j = i - saut; if (j >= 0 && D[k - 1][j] > m) { m = D[k - 1][j]; mi = j; } if (mi < 0) continue; d[i] = m + S[k][i]; r[i] = mi; } else d[i] = S[k][i];
    }
    D.push(d); R.push(r);
  }
  let i = 0; for (let j = 0; j < N; j++) if (D[K - 1][j] > D[K - 1][i]) i = j;
  if (D[K - 1][i] < -1e8) return { note: 0, xs: null, n: onsets.reduce((s, o) => s + o.heads.length, 0) };
  const I = []; for (let k = K - 1; k >= 0; k--) { I[k] = i; i = R[k][i]; }
  let ok = 0, n = 0; I.forEach((j, k) => { for (const v of T[k]) { n++; if (Math.max(v[j], v[j - 1] ?? 0, v[j + 1] ?? 0) > 0.8) ok++; } });
  return { note: ok / n, xs: I.map((j) => a + j * pas), n };
}
