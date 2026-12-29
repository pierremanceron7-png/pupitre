// Fichier de projet « .pupitre » : la partition, ses annotations et ses réglages, en un seul fichier.
const INKS = { crayon: ['noir', 'rouge', 'bleu', 'vert'], surligneur: ['jaune', 'vert', 'rose', 'bleu'], texte: ['noir', 'rouge', 'bleu', 'vert'] };
const num = (v) => typeof v === 'number' && Number.isFinite(v), ancre = (a) => a && Number.isInteger(a.m) && a.m >= 0 && num(a.u) && Number.isInteger(a.s) && a.s >= 0 && num(a.d);

/** Ne garde d'une annotation que ce que l'application comprend ; null si elle est illisible. */
export function cleanItem(it) {
  if (!it || !INKS[it.t]) return null;
  const c = INKS[it.t].includes(it.c) ? it.c : INKS[it.t][0], a = ancre(it.a) ? { m: it.a.m, u: it.a.u, s: it.a.s, d: it.a.d } : null;
  if (it.t === 'texte') return a && typeof it.v === 'string' && it.v.trim() ? { t: it.t, c, a, v: it.v.trim().slice(0, 60) } : null;
  if (a && Array.isArray(it.p) && it.p.length >= 2 && it.p.length % 2 === 0 && it.p.every(num)) return { t: it.t, c, a, p: it.p };
  if (Array.isArray(it.q) && it.q.length && it.q.every((k) => Array.isArray(k) && ancre({ m: k[0], u: k[1], s: k[2], d: k[3] }))) return { t: it.t, c, q: it.q.map((k) => k.slice(0, 4)) };
  return null;
}
const reglages = (p) => ({ ...(num(p?.bpm) && p.bpm >= 15 && p.bpm <= 240 ? { bpm: p.bpm } : {}), ...(['auto', 'doux', 'fonds', 'tutti'].includes(p?.jeux) ? { jeux: p.jeux } : {}), ...(['court', 'normal', 'long'].includes(p?.fermata) ? { fermata: p.fermata } : {}) });

export const isProject = (bytes) => { let i = 0; if (bytes[0] === 0xef) i = 3; while (bytes[i] === 32 || bytes[i] === 10 || bytes[i] === 13) i++; return bytes[i] === 0x7b; };
export const packProject = (title, xml, projet) => JSON.stringify({ format: 'pupitre', version: 1, title, projet: { items: projet.items ?? [], ...reglages(projet) }, xml });
export function unpackProject(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('fichier de projet abîmé'); }
  if (d?.format !== 'pupitre' || typeof d.xml !== 'string') throw new Error("ce n'est pas un projet Pupitre");
  if (d.version > 1) throw new Error('projet créé avec une version plus récente : mettez Pupitre à jour');
  return { title: typeof d.title === 'string' && d.title.trim() ? d.title.trim().slice(0, 120) : 'Projet', xml: d.xml, projet: { items: (Array.isArray(d.projet?.items) ? d.projet.items : []).map(cleanItem).filter(Boolean), ...reglages(d.projet) } };
}
export const fileName = (title) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Projet'}.pupitre`;
