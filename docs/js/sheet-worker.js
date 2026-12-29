// Analyse un PDF hors du fil principal : l'écran reste vivant pendant la recherche.
import { readPage } from './core/sheet.js';
import { linkScore, pageLayout } from './core/link.js';

let pages = [];
self.onmessage = ({ data: d }) => {
  try {
    if (d.type === 'page') {
      const img = { data: d.gris, w: d.w, h: d.h }, sys = readPage(img, d.nb);
      if (sys.length) pages.push({ n: d.n, img, sys, ...pageLayout(img, sys) });
      postMessage({ id: d.id, ok: { lignes: sys.length } });
    } else if (d.type === 'lier') postMessage({ id: d.id, ok: { lignes: pages.reduce((s, p) => s + p.sys.length, 0), link: pages.length ? linkScore(d.score, pages, { seuil: d.seuil }) : null } });
  } catch (e) { postMessage({ id: d.id, erreur: String(e?.message ?? e) }); }
};
