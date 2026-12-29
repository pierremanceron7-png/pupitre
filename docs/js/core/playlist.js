// Ce que l'orgue doit jouer : une liste de touches enfoncées et relâchées, en secondes au tempo de base.
// La partition n'est pas modifiée : seules sont ajoutées l'articulation et les trilles écrits.
import { buildLoudness } from './nuances.js';
import { REGISTRATIONS } from './pipes.js';

const GRADIN = [0.36, 0.62, 0.86];   // au-delà : fonds, plein jeu, tutti
export const FORCE = { doux: 0.3, fonds: 0.55, plein: 0.8, tutti: 1 };
const niveau = (v) => REGISTRATIONS[GRADIN.filter((g) => v > g).length];
export const soundId = (reg, pied, midi) => `${reg}/${pied ? 'P' : 'M'}/${midi}`;

/** Partie d'une portée : main droite en haut, pédale en bas s'il y a au moins trois portées, main gauche entre les deux. */
export const partOf = (score, staff) => (score.staves >= 3 && staff === score.staves - 1 ? 'ped' : staff === 0 ? 'md' : 'mg');

/** registration : 'auto' (suit la partition), ou l'une de REGISTRATIONS. parties : { md, mg, ped }, false pour faire taire. */
export function buildPlaylist(score, tl, registration = 'auto', parties = {}) {
  const auto = registration === 'auto', force = auto ? buildLoudness(score) : () => FORCE[registration];
  const pedale = score.staves >= 3 ? score.staves - 1 : -1, suivante = new Map(), events = [];
  const notes = score.notes.filter((n) => parties[partOf(score, n.staff)] !== false).map((n) => ({ n, on: tl.toSec(n.onQ), off: tl.toSec(n.offQ), pied: n.staff === pedale }));
  // Deux mains sur la même touche au même instant : un seul tuyau parle.
  const vues = new Map();
  const uniques = notes.filter((x) => { const k = `${x.pied}/${x.n.midi}/${x.n.onQ}`, y = vues.get(k); if (y) { y.off = Math.max(y.off, x.off); return false; } vues.set(k, x); return true; });
  for (let i = uniques.length - 1; i >= 0; i--) {
    const { n, on, pied } = uniques[i], cle = `${pied}/${n.midi}`, apres = suivante.get(cle), reg = niveau(force(n.onQ + 1e-3)); let { off } = uniques[i];
    if (n.staccato) off = on + (off - on) * 0.5;
    // Note répétée : la touche doit remonter avant de rejouer.
    if (apres !== undefined && off > apres - 0.07) off = Math.max(on + 0.04, Math.min(off, apres - Math.min(0.07, (apres - on) * 0.3)));
    suivante.set(cle, on);
    const joue = (midi, a, b) => events.push({ on: a, off: b, midi, pied, reg, id: soundId(reg, pied, midi), onQ: n.onQ });
    if (n.trill && off - on > 0.25) { const m = Math.max(2, Math.round((off - on) / 0.11)), d = (off - on) / m; for (let j = 0; j < m; j++) joue(j % 2 && j < m - 1 ? n.trill : n.midi, on + j * d, on + (j + 1) * d - (j < m - 1 ? 0.012 : 0)); }
    else joue(n.midi, on, off);
  }
  events.sort((a, b) => a.on - b.on || a.midi - b.midi);
  return { events, force: (t) => force(tl.toQ(t)), ids: [...new Set(events.map((e) => e.id))], duration: tl.duration };
}
