// PDF d'origine : ouverture, analyse, et dessin des pages telles qu'elles ont été gravées par l'éditeur.
const V = new URL('../vendor/pdfjs/', import.meta.url).href, LARGEUR = 1600, MAX = 80;
let lib = null;
const pdfjs = () => (lib ??= import(`${V}pdf.min.mjs`).then((m) => { m.GlobalWorkerOptions.workerSrc = `${V}pdf.worker.min.mjs`; return m; }).catch((e) => { lib = null; throw e; }));

export const isPdf = (b) => { for (let i = 0; i < Math.min(1024, b.length - 4); i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46) return true; return false; };

export async function openPdf(bytes) {
  const m = await pdfjs();
  try { return await m.getDocument({ data: new Uint8Array(bytes).slice(), standardFontDataUrl: `${V}standard_fonts/`, wasmUrl: `${V}wasm/`, isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise; }
  catch (e) { throw new Error(e?.name === 'PasswordException' ? 'ce PDF est protégé par un mot de passe' : 'PDF illisible'); }
}

/** Lit toutes les pages, puis rend `lier(score)` : la correspondance avec un morceau, ou null. */
export async function readPdf(bytes, { nb = 0, onPage = () => {} } = {}) {
  const doc = await openPdf(bytes), w = new Worker(new URL('./sheet-worker.js', import.meta.url), { type: 'module' }), attente = new Map(); let id = 0, lignes = 0;
  w.onmessage = ({ data }) => { const p = attente.get(data.id); attente.delete(data.id); if (data.erreur) p.ko(new Error(data.erreur)); else p.ok(data.ok); };
  w.onerror = (e) => { for (const p of attente.values()) p.ko(new Error(e.message || 'analyse impossible')); attente.clear(); };
  const demander = (msg, tr = []) => new Promise((ok, ko) => { attente.set(++id, { ok, ko }); w.postMessage({ ...msg, id }, tr); });
  const fermer = () => { w.terminate(); doc.destroy?.(); };
  try {
    if (doc.numPages > MAX) throw new Error(`${doc.numPages} pages : ${MAX} au maximum`);
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true, alpha: false });
    for (let n = 1; n <= doc.numPages; n++) {
      onPage(n, doc.numPages);
      const p = await doc.getPage(n), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: LARGEUR / v0.width });
      if (v.height > 4 * LARGEUR) { p.cleanup(); continue; }
      c.width = LARGEUR; c.height = Math.round(v.height); await p.render({ canvas: c, canvasContext: g, viewport: v }).promise; p.cleanup();
      const { data } = g.getImageData(0, 0, c.width, c.height), gris = new Uint8Array(c.width * c.height); for (let i = 0, j = 0; i < gris.length; i++, j += 4) gris[i] = (data[j] * 77 + data[j + 1] * 151 + data[j + 2] * 28) >> 8;
      lignes += (await demander({ type: 'page', n, gris, w: c.width, h: c.height, nb }, [gris.buffer])).lignes;
    }
    c.width = c.height = 0;
    if (!lignes) throw new Error('aucune portée reconnue (photo ou numérisation trop floue ?)');
  } catch (e) { fermer(); throw e; }
  return { fermer, lier: async (score, seuil) => (await demander({ type: 'lier', seuil, score: { measures: score.measures, drawn: score.drawn, staves: score.staves } })).link };
}
/** La correspondance va-t-elle bien avec cette version de la partition ? */
export const linkFits = (link, score, places) => link?.mesures?.length === score.measures.length && link.mesures.every((m, i) => !m || m.pts.length === places[i].length);
