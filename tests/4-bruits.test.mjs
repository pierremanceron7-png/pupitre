// Ce qui n'est pas la musique ne doit pas faire avancer la partition.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as O from './lib/orgue.mjs'; import { partition } from './lib/partitions.mjs'; import { Tracker, gateDb } from '../docs/js/core/tracker.js';
const { SR } = O, rnd = O.hasard(42);
/** Voix : hauteur qui glisse, formants qui changent à chaque syllabe, pauses. */
function parole(sec) { const x = new Float32Array(sec * SR); let ph = 0, f0 = 120, F = [500, 1500], amp = 0; for (let i = 0; i < x.length; i++) { if (i % 2900 === 0) { F = [300 + 500 * rnd(), 900 + 1500 * rnd()]; amp = rnd() < 0.8 ? 0.4 + 0.6 * rnd() : 0; } if (i % 160 === 0) f0 = Math.max(90, Math.min(210, f0 + (rnd() - 0.5) * 8)); ph += f0 / SR; let s = 0; for (let h = 1; h < 25; h++) { const f = h * f0; s += Math.sin(2 * Math.PI * h * ph) * (Math.exp(-(((f - F[0]) / 150) ** 2)) + 0.5 * Math.exp(-(((f - F[1]) / 200) ** 2)) + 0.03); } x[i] = s * amp * Math.sin((Math.PI * (i % 2900)) / 2900); } return x; }
const souffle = (sec) => new Float32Array(sec * SR).map(() => rnd() * 2 - 1);
const chocs = (sec) => { const x = new Float32Array(sec * SR); for (let c = 0; c < sec * 2; c++) { const o = Math.floor(rnd() * (x.length - 3000)); for (let i = 0; i < 2500; i++) x[o + i] += (rnd() * 2 - 1) * Math.exp(-i / 350); } return x; };
for (const m of ['Stay', 'Nessun', 'complète', 'facile']) test(`${m} : parole, souffle et chocs avant de jouer ne lancent pas le curseur`, () => {
  const T = new Tracker(partition(m));
  for (const [nom, x] of [['parole', O.eglise(parole(15), { rt60: 3 })], ['souffle', souffle(10)], ['chocs', chocs(10)]]) { T.start(0, { sampleRate: SR }); let max = 0; T.push(O.micro(x), (u) => { max = Math.max(max, u.t); }); assert.ok(max < 3, `${nom} : le curseur a avancé de ${max.toFixed(1)} s`); }
});
test('silence : rien ne bouge, et une mesure touchée devient la nouvelle attente', () => {
  const s = partition('facile'), T = new Tracker(s); T.start(0, { sampleRate: SR }); let u; T.push(new Float32Array(3 * SR), (x) => { u = x; }); assert.equal(u.state, 'attend'); assert.equal(u.sound, false);
  T.relocate(s.measures[20].startQ, s.measures[21].startQ); T.push(new Float32Array(SR), (x) => { u = x; }); assert.ok(Math.abs(u.q - s.measures[20].startQ) < 1e-6);
});
test("recalage au doigt pendant le jeu : calé en moins d'une seconde", () => {
  const s = partition('facile'), T = new Tracker(s), jeu = O.interpreter(s, T.tl, { de: 90, a: 130, seed: 5 }), a = O.micro(O.eglise(O.tuyaux(jeu), { rt60: 3 }));
  T.start(0, { sampleRate: SR }); const half = 12 * SR; T.push(a.subarray(0, half), () => {}); const q = jeu.verite(12), mi = s.measures.findIndex((x) => x.startQ + x.lenQ > q), m = s.measures[mi]; T.relocate(m.startQ, m.startQ + m.lenQ);
  let k = 0; T.push(a.subarray(half), (u) => { const t = 12 + ++k * 0.05; if (t > 13 && t < jeu.fin - 0.5) assert.ok(Math.abs(u.q - jeu.verite(t)) < 2, `à ${t.toFixed(1)} s : ${u.q.toFixed(1)} au lieu de ${jeu.verite(t).toFixed(1)}`); });
});
test('même résultat à 48 000, 44 100 et 16 000 Hz (le micro de la tablette impose sa cadence)', () => {
  const s = partition('facile'), T = new Tracker(s), jeu = O.interpreter(s, T.tl, { a: 24, seed: 6 }), a = O.micro(O.tuyaux(jeu));
  for (const sr of [48000, 44100, 16000]) { const r = sr / SR, x = new Float32Array(Math.floor(a.length * r) - 4).map((_, i) => { const p = i / r, j = Math.floor(p), f = p - j; return (a[j] ?? 0) * (1 - f) + (a[j + 1] ?? 0) * f; }); T.start(0, { sampleRate: sr }); const seen = []; T.push(x, (u) => seen.push(u.q)); const t = 15; assert.ok(Math.abs(seen[Math.round(t / 0.05)] - jeu.verite(t)) < 1, `${sr} Hz : ${seen[Math.round(t / 0.05)]} au lieu de ${jeu.verite(t)}`); }
});
test('la sensibilité abaisse le seuil', () => { for (let i = 1; i < 10; i++) assert.ok(gateDb(i + 1) < gateDb(i)); });
