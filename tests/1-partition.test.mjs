// Lecture des partitions : mesures, changements de mesure, ralentis, points d'orgue.
import test from 'node:test'; import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import { fichiers, lire, partition } from './lib/partitions.mjs';
import { parseScore, readTempoWords, measureAt, beatLength } from '../docs/js/core/score.js';
import { buildTimeline, FERMATA } from '../docs/js/core/timeline.js';
import { prepareForDisplay, wrapText } from '../docs/js/core/display.js';
import { readScoreFile, niceTitle } from '../docs/js/core/files.js';

const sig = (s) => JSON.stringify([s.notes, s.measures, s.fermatas, s.marks]);

for (const f of fichiers) test(`${f} : lisible, 3 portées, mesures pleines`, () => {
  const s = parseScore(lire(f));
  assert.equal(s.staves, 3);
  for (const m of s.measures) assert.ok(Math.abs(m.lenQ - (m.beats * 4) / m.beatType) < 1e-6, `mesure ${m.number} : ${m.lenQ} noires`);
  assert.ok(s.notes.every((n) => n.offQ > n.onQ && n.midi >= 24 && n.midi <= 108 && n.offQ <= s.lengthQ + 1e-6));
});

for (const f of fichiers) test(`${f} : la préparation de l'affichage ne touche pas aux notes`, () => {
  const xml = lire(f); assert.equal(sig(parseScore(prepareForDisplay(xml))), sig(parseScore(xml)));
});

test("No Time For Caution passe de 3/4 à 4/4 à la mesure 38", () => {
  const s = partition('complète');
  assert.deepEqual([s.measures[36].beats, s.measures[37].beats], [3, 4]);
  assert.equal(s.measures[37].startQ, 37 * 3);
  assert.equal(s.measures[measureAt(s, 111)].number, '38'); assert.equal(s.measures[measureAt(s, 110.99)].number, '37');
});

test('Nessun Dorma : mesures à 2/4 au milieu du 4/4', () => {
  const s = partition('Nessun'); assert.deepEqual([9, 10, 11].map((i) => s.measures[i].lenQ), [4, 2, 4]);
});

test('le ralenti de la mesure 58 ralentit, et la durée totale est celle de votre MIDI GrandOrgue', () => {
  const s = partition('facile'), tl = buildTimeline(s);
  const beat = (q) => tl.toSec(q + 1) - tl.toSec(q);
  assert.ok(Math.abs(beat(180) - 1) < 1e-6);
  assert.ok(beat(191) < beat(192) && beat(192) < beat(193) && beat(193) < beat(194));
  assert.ok(Math.abs(tl.duration - 205.8) < 3, `${tl.duration}`);
});

test("points d'orgue : Stay mesure 33 dure plus longtemps, la suite reprend le tempo", () => {
  const s = partition('Stay'), m = s.measures[32];
  const d = (f) => { const tl = buildTimeline(s, { fermata: f }); return tl.toSec(m.startQ + 4) - tl.toSec(m.startQ); };
  assert.ok(d(FERMATA.court) > 4 && d(FERMATA.normal) > d(FERMATA.court) && d(FERMATA.long) > d(FERMATA.normal));
  const tl = buildTimeline(s); assert.ok(Math.abs(tl.toSec(140) - tl.toSec(139) - 1) < 1e-6);
});

test('aller-retour position <-> temps', () => {
  for (const f of fichiers) { const s = parseScore(lire(f)), tl = buildTimeline(s); for (let q = 0; q <= s.lengthQ; q += 0.37) assert.ok(Math.abs(tl.toQ(tl.toSec(q)) - q) < 1e-6); }
});

test('indications de tempo en toutes lettres', () => {
  assert.deepEqual(readTempoWords('Noire = 60'), [{ kind: 'bpm', bpm: 60 }]);
  assert.deepEqual(readTempoWords('Blanche pointée = 40'), [{ kind: 'bpm', bpm: 120 }]);
  assert.deepEqual(readTempoWords('rit. cresc.'), [{ kind: 'rit' }]);
  assert.deepEqual(readTempoWords('a tempo'), [{ kind: 'atempo' }]);
  assert.deepEqual(readTempoWords('poco accel.'), [{ kind: 'accel' }]);
  assert.deepEqual(readTempoWords('MD et MG : clavier I, écrit à la main'), []);
  assert.equal(beatLength({ beats: 6, beatType: 8 }), 1.5); assert.equal(beatLength({ beats: 3, beatType: 4 }), 1);
});

test('fichier .mxl (MusicXML compressé) et titres', async () => {
  const xml = Buffer.from(lire(fichiers[0])), name = Buffer.from('score.xml'), data = zlib.deflateRawSync(xml);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(xml.length, 24); cen.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
  const zip = new Uint8Array(Buffer.concat([local, name, data, cen, name, end]));
  assert.equal(await readScoreFile(zip.buffer), xml.toString('utf8'));
  assert.equal(niceTitle('stay.xml', 'Stay orgue corrige.musicxml'), 'Stay'); assert.equal(niceTitle('Mon titre', 'x.mxl'), 'Mon titre');
});

test('un fichier qui n\'est pas une partition est refusé clairement', () => { assert.throws(() => parseScore('<html><body></body></html>'), /MusicXML/); assert.throws(() => parseScore('<score-partwise><part>'), /XML/); });

test('les longues indications de registration sont coupées en lignes, sans perdre un mot', () => { const t = 'boîte fermée · GO : ôter Gambe, Octave, Plein jeu, anches · Péd. : ôter anches et tirasse GO', w = wrapText(t); assert.ok(w.split('\n').every((l) => l.length <= 32)); assert.equal(w.replace(/\s+/g, ' '), t); });
