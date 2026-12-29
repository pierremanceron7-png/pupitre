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
/** Vérifie la correspondance PDF / partition d'un fichier de projet ; null si elle est inutilisable. */
export function cleanLink(l) {
  const paire = (a) => Array.isArray(a) && a.length === 2 && a.every(num), L = (a) => Array.isArray(a), ent = (v) => Number.isInteger(v) && v >= 0;
  if (l?.version !== 1 || !(l.w > 0) || !L(l.pages) || !l.pages.length || !L(l.mesures)) return null;
  if (!l.pages.every((p) => p && ent(p.n) && p.n > 0 && num(p.h) && L(p.boite) && p.boite.length === 4 && p.boite.every(num) && L(p.sys) && p.sys.length && p.sys.every((s) => L(s) && s.length && s.every(paire)) && L(p.coupes) && p.coupes.length === p.sys.length - 1 && p.coupes.every(num))) return null;
  if (!l.mesures.every((m) => m === null || (m && ent(m.p) && ent(m.s) && l.pages[m.p]?.sys[m.s] && num(m.x0) && num(m.x1) && L(m.pts) && m.pts.every(num)))) return null;
  return { version: 1, note: num(l.note) ? l.note : 0, w: l.w, pages: l.pages.map(({ n, h, boite, coupes, sys }) => ({ n, h, boite, coupes, sys })), mesures: l.mesures.map((m) => m && { p: m.p, s: m.s, x0: m.x0, x1: m.x1, pts: m.pts, note: num(m.note) ? m.note : 0 }) };
}
const enTexte = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const enOctets = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const lirePdf = (p) => { try { const link = cleanLink(p?.link); return link && typeof p.data === 'string' ? { name: String(p.name ?? 'partition.pdf').slice(0, 200), bytes: enOctets(p.data), link } : null; } catch { return null; } };

const reglages = (p) => ({ ...(['pdf', 'gravure'].includes(p?.vue) ? { vue: p.vue } : {}), ...(num(p?.bpm) && p.bpm >= 15 && p.bpm <= 240 ? { bpm: p.bpm } : {}), ...(['auto', 'doux', 'fonds', 'tutti'].includes(p?.jeux) ? { jeux: p.jeux } : {}), ...(['court', 'normal', 'long'].includes(p?.fermata) ? { fermata: p.fermata } : {}) });

export const isProject = (bytes) => { let i = 0; if (bytes[0] === 0xef) i = 3; while (bytes[i] === 32 || bytes[i] === 10 || bytes[i] === 13) i++; return bytes[i] === 0x7b; };
export const packProject = (title, xml, projet, pdf = null) => JSON.stringify({ format: 'pupitre', version: 1, title, projet: { items: projet.items ?? [], ...reglages(projet) }, xml, ...(pdf ? { pdf: { name: pdf.name, link: pdf.link, data: enTexte(new Uint8Array(pdf.bytes)) } } : {}) });
export function unpackProject(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('fichier de projet abîmé'); }
  if (d?.format !== 'pupitre' || typeof d.xml !== 'string') throw new Error("ce n'est pas un projet Pupitre");
  if (d.version > 1) throw new Error('projet créé avec une version plus récente : mettez Pupitre à jour');
  return { title: typeof d.title === 'string' && d.title.trim() ? d.title.trim().slice(0, 120) : 'Projet', xml: d.xml, projet: { items: (Array.isArray(d.projet?.items) ? d.projet.items : []).map(cleanItem).filter(Boolean), ...reglages(d.projet) }, pdf: d.pdf ? lirePdf(d.pdf) : null };
}
export const fileName = (title) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Projet'}.pupitre`;
