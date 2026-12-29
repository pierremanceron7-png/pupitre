// Lit un MusicXML et en tire ce dont les deux modes ont besoin :
// mesures, notes (liaisons fusionnées), tempos, ralentis, points d'orgue.
// Toutes les positions sont en noires depuis le début du morceau (« q »).

import { parseXml } from './xml.js';

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LETTRES = 'CDEFGAB', DIESES = 'FCGDAEB';
/** Note voisine du dessus dans l'armure (pour jouer un trille). */
function upperNeighbour(p, midi, fifths) {
  const i = LETTRES.indexOf(p.textOf('step')), l = LETTRES[(i + 1) % 7], o = DIESES.indexOf(l);
  const alter = fifths > 0 && o < fifths ? 1 : fifths < 0 && 6 - o < -fifths ? -1 : 0;
  const base = STEP[l] + alter - STEP[LETTRES[i]] - Math.round(p.num('alter', 0));
  return midi + (((base % 12) + 12) % 12 || 1);
}
/** Rang de la ligne du bas d'une portée, compté en degrés depuis do 0. */
const basDePortee = (c) => { const s = c.textOf('sign'), l = c.num('line', s === 'F' ? 4 : s === 'C' ? 3 : 2); return { G: 32, F: 24, C: 28 }[s] + 7 * c.num('clef-octave-change', 0) - 2 * (l - 1) || 30; };
const UNIT = { maxima: 32, long: 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 };
const UNIT_FR = { ronde: 4, blanche: 2, noire: 1, croche: 0.5, whole: 4, half: 2, quarter: 1, eighth: 0.5 };
const r6 = (x) => Math.round(x * 1e6) / 1e6;

/** Reconnaît les indications de tempo écrites en toutes lettres. */
export function readTempoWords(text) {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const out = [];
  const m = /\b(ronde|blanche|noire|croche|whole|half|quarter|eighth)\b\s*(pointee|dotted)?\s*(?:=|~|a)\s*(?:env\.?|ca\.?|c\.)?\s*(\d{2,3})/.exec(t);
  if (m) out.push({ kind: 'bpm', bpm: +m[3] * UNIT_FR[m[1]] * (m[2] ? 1.5 : 1) });
  else if (/\b(a tempo|tempo primo|tempo i|1er tempo|au mouvement|au mouvt)\b/.test(t)) out.push({ kind: 'atempo' });
  if (/\b(rit|ritard|ritardando|ritenuto|riten|rall|rallentando|allargando|allarg|slentando|en ralentissant|ralentir|en elargissant|cedez)\b/.test(t)) out.push({ kind: 'rit' });
  else if (/\b(accel|accelerando|stringendo|string|en pressant|pressez|animez)\b/.test(t)) out.push({ kind: 'accel' });
  return out;
}

export function parseScore(xmlText) {
  const root = parseXml(xmlText);
  if (root.tag !== 'score-partwise') throw new Error(root.tag === 'score-timewise' ? 'MusicXML « timewise » non pris en charge' : "Ce fichier n'est pas une partition MusicXML");
  const parts = root.all('part');
  if (!parts.length) throw new Error('Partition vide');

  const nMeasures = Math.max(...parts.map((p) => p.all('measure').length));
  const lens = new Array(nMeasures).fill(0);
  const measures = Array.from({ length: nMeasures }, () => ({ number: '', beats: 4, beatType: 4 }));
  const raw = [];     // notes avec position relative à leur mesure
  const marks = [];   // tempos et textes
  const fermatas = [];
  const nuances = []; // nuances, soufflets et textes : force du jeu en lecture sonore
  const placed = [];  // position de chaque <note> dans l'ordre du fichier : sert au curseur
  let repeats = false, staffBase = 0;

  parts.forEach((part) => {
    const clefs = [];
    let div = 1, beats = 4, beatType = 4, transpose = 0, staves = 1, fifths = 0;
    part.all('measure').forEach((m, mi) => {
      let pos = 0, max = 0, last = 0;
      measures[mi].number ||= m.get('number') ?? String(mi + 1);
      for (const e of m.children) {
        if (e.tag === 'attributes') {
          div = e.num('divisions', div);
          staves = Math.max(staves, e.num('staves', 1));
          fifths = e.num('key/fifths', fifths);
          const t = e.child('time');
          if (t && t.child('beats')) { beats = t.textOf('beats').split('+').reduce((a, b) => a + +b, 0); beatType = t.num('beat-type', 4); }
          for (const c of e.all('clef')) clefs[+(c.get('number') ?? 1)] = basDePortee(c);
          const tr = e.child('transpose');
          if (tr) transpose = tr.num('chromatic', 0) + 12 * tr.num('octave-change', 0);
        } else if (e.tag === 'backup') pos -= e.num('duration', 0) / div;
        else if (e.tag === 'forward') pos += e.num('duration', 0) / div;
        else if (e.tag === 'note') {
          const dur = e.num('duration', 0) / div;
          const grace = !!e.child('grace'), chord = !!e.child('chord');
          const on = chord ? last : pos;
          const ht = e.child('pitch'), pt = e.num('staff', 1);
          // pos : hauteur sur la portée, en demi-interlignes depuis la ligne du bas (null pour un silence). creuse : 0 noire, 1 blanche, 2 ronde.
          placed.push({ mi, at: on, grace, staff: staffBase + pt - 1, pos: ht ? 7 * ht.num('octave') + LETTRES.indexOf(ht.textOf('step')) - (clefs[pt] ?? 30) : null, creuse: { half: 1, whole: 2, breve: 2 }[e.textOf('type')] ?? 0 });
          const nota = e.child('notations');
          if (nota && nota.child('fermata')) fermatas.push({ mi, at: on, dur });
          const p = e.child('pitch');
          if (p && !grace && !e.child('cue')) {
            const midi = 12 * (p.num('octave') + 1) + STEP[p.textOf('step')] + Math.round(p.num('alter', 0)) + transpose;
            const ties = e.all('tie').map((t) => t.get('type'));
            const art = nota?.child('articulations'), r = { mi, at: on, dur, midi, staff: staffBase + e.num('staff', 1) - 1, start: ties.includes('start'), stop: ties.includes('stop') };
            if (art && (art.child('staccato') || art.child('staccatissimo'))) r.staccato = true;
            if (nota?.child('ornaments')?.child('trill-mark')) r.trill = upperNeighbour(p, midi, fifths);
            raw.push(r);
          }
          if (!grace && !chord) { last = pos; pos += dur; }
        } else if (e.tag === 'direction' || e.tag === 'sound') {
          const at = Math.max(0, pos + (e.tag === 'direction' ? e.num('offset', 0) / div : 0));
          const snd = e.tag === 'sound' ? e : e.child('sound');
          let bpm = snd && snd.get('tempo') ? parseFloat(snd.get('tempo')) : null;
          for (const mt of e.walk('metronome')) {
            const per = parseFloat((mt.textOf('per-minute') || '').replace(/[^\d.]/g, ''));
            const u = UNIT[mt.textOf('beat-unit')];
            if (bpm === null && per && u) bpm = per * u * (mt.child('beat-unit-dot') ? 1.5 : 1);
          }
          const words = [...e.walk('words')].map((w) => w.text).join(' ');
          const staff = staffBase + e.num('staff', 1) - 1;
          for (const d of e.walk('dynamics')) if (d.children[0]) nuances.push({ mi, at, staff, kind: 'dyn', value: d.children[0].tag });
          for (const w of e.walk('wedge')) nuances.push({ mi, at, staff, kind: 'wedge', value: w.get('type') });
          if (words) nuances.push({ mi, at, staff, kind: 'words', value: words });
          for (const w of words ? readTempoWords(words) : []) {
            if (w.kind !== 'bpm') marks.push({ mi, at, kind: w.kind });
            else if (bpm === null) bpm = w.bpm;
          }
          if (bpm) marks.push({ mi, at, kind: 'bpm', bpm });
        } else if (e.tag === 'barline' && e.child('repeat')) repeats = true;
        if (pos > max) max = pos;
      }
      if (max > lens[mi]) lens[mi] = max;
      if (part === parts[0]) Object.assign(measures[mi], { beats, beatType });
    });
    staffBase += staves;
  });

  // Positions absolues. Une mesure vide prend la durée de sa signature.
  let q = 0;
  measures.forEach((m, i) => {
    m.index = i; m.startQ = r6(q);
    m.lenQ = r6(lens[i] || (m.beats * 4) / m.beatType);
    q += m.lenQ;
  });
  const abs = (x) => r6(measures[x.mi].startQ + x.at);

  // Fusion des liaisons de prolongation, portée par portée et hauteur par hauteur.
  const notes = [], open = new Map();
  raw.sort((a, b) => a.mi - b.mi || a.at - b.at);
  for (const r of raw) {
    const onQ = abs(r), offQ = r6(onQ + r.dur), key = r.staff * 128 + r.midi;
    const prev = open.get(key);
    if (r.stop && prev && Math.abs(prev.offQ - onQ) < 1e-3) { prev.offQ = offQ; if (!r.start) open.delete(key); continue; }
    const n = { onQ, offQ, midi: r.midi, staff: r.staff };
    if (r.staccato && !r.start) n.staccato = true;
    if (r.trill) n.trill = r.trill;
    notes.push(n);
    if (r.start) open.set(key, n); else open.delete(key);
  }
  notes.sort((a, b) => a.onQ - b.onQ || a.midi - b.midi);

  // noteQ[i] : position de la note « n{i} » du dessin (NaN pour un ornement).
  const noteQ = Float64Array.from(placed, (p) => (p.grace ? NaN : abs(p)));

  const uniq = (arr, key) => [...new Map(arr.map((x) => [key(x), x])).values()];
  const fer = uniq(fermatas.map((f) => ({ q: abs(f), dur: f.dur })).sort((a, b) => a.dur - b.dur), (f) => f.q).sort((a, b) => a.q - b.q);
  const mk = uniq(marks.map((m) => ({ q: abs(m), kind: m.kind, bpm: m.bpm })), (m) => m.q + m.kind + m.bpm).sort((a, b) => a.q - b.q);

  const creator = root.child('identification')?.all('creator').find((c) => c.get('type') === 'composer')?.text.trim();
  return {
    title: root.textOf('work/work-title') || root.textOf('movement-title') || '',
    composer: creator && !/^music21$/i.test(creator) ? creator : '',
    measures, notes, noteQ, drawn: placed.filter((p) => !p.grace).map((p) => ({ mi: p.mi, q: abs(p), staff: p.staff, pos: p.pos, creuse: p.creuse })), marks: mk, nuances: nuances.map((x) => ({ q: abs(x), kind: x.kind, value: x.value, staff: x.staff })).sort((a, b) => a.q - b.q), fermatas: fer, staves: staffBase, lengthQ: r6(q), repeats,
  };
}

/** Indice de la mesure qui contient la position q. */
export function measureAt(score, q) {
  const ms = score.measures;
  let lo = 0, hi = ms.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ms[mid].startQ <= q + 1e-6) lo = mid; else hi = mid - 1; }
  return lo;
}

/** Longueur d'un temps battu, en noires (6/8 se bat à la noire pointée). */
export function beatLength(m) {
  const compound = m.beatType >= 8 && m.beats % 3 === 0 && m.beats > 3;
  return (compound ? 12 : 4) / m.beatType;
}
