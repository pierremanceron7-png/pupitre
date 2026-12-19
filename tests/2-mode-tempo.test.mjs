// Mode 1 : le curseur avance au tempo demandé, quoi que fasse l'affichage.
import test from 'node:test'; import assert from 'node:assert/strict';
import { partition } from './lib/partitions.mjs';
import { buildTimeline } from '../docs/js/core/timeline.js'; import { Transport } from '../docs/js/core/transport.js';

const neuf = (m) => { const s = partition(m); return new Transport(s, buildTimeline(s)); };
/** Fait passer `sec` secondes avec des images irrégulières, comme sur une vraie tablette. */
const passe = (t, sec, sur = () => {}) => { let x = 0; while (x < sec - 1e-9) { const dt = Math.min(sec - x, 0.008 + Math.random() * 0.04); t.tick(dt); x += dt; sur(x); } };
const proche = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} au lieu de ${b}`);

test('décompte de 3 temps en 3/4, de 4 temps en 4/4, puis départ exact', () => {
  for (const [mi, n] of [[0, 3], [40, 4]]) {
    const t = neuf('facile'); t.gotoMeasure(mi); const q0 = t.q; t.start();
    const vus = new Set(); passe(t, n - 0.01, () => vus.add(t.countNumber));
    assert.deepEqual([...vus], Array.from({ length: n }, (_, i) => i + 1)); proche(t.q, q0);
    passe(t, 1.01); assert.equal(t.state, 'run'); proche(t.q, q0 + 1, 1e-4);
  }
});
test('à 60 puis à 90, sans dérive, en traversant 3/4 -> 4/4', () => {
  const t = neuf('complète'); t.countMeasures = 0; t.start(); passe(t, 60); proche(t.q, 60, 1e-6);
  t.setBpm(90); proche(t.q, 60); passe(t, 60); proche(t.q, 150, 1e-6); assert.equal(t.score.measures[t.measure].number, '47');
});
test('pause : le curseur ne bouge plus ; reprise au début de la mesure', () => {
  const t = neuf('moyenne'); t.countMeasures = 0; t.start(); passe(t, 10.5); t.pause(); const q = t.q; passe(t, 30); proche(t.q, q);
  t.countMeasures = 1; t.start(); proche(t.q, 9); assert.equal(t.state, 'count'); passe(t, 4); proche(t.q, 10, 1e-4);
});
test("recul d'une mesure", () => {
  const t = neuf('facile'); t.countMeasures = 0; t.gotoMeasure(10); t.start(); passe(t, 0.3); t.back(); assert.equal(t.measure, 9);
  passe(t, 2.5); t.back(); assert.equal(t.measure, 9); t.pause(); t.back(); assert.equal(t.measure, 8); t.gotoMeasure(0); t.back(); proche(t.q, 0);
});
test("ralenti et point d'orgue : la fin arrive au bon moment et s'arrête", () => {
  const t = neuf('facile'); t.countMeasures = 0; t.gotoMeasure(56); const reste = t.tl.duration - t.t; t.start();
  passe(t, reste - 0.1); assert.equal(t.state, 'run'); passe(t, 0.2); assert.equal(t.state, 'end'); proche(t.q, t.score.lengthQ);
});
