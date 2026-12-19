// Mode 2 : le suivi écoute un orgue simulé (jeux, église, micro de tablette) et doit rester calé.
// Les tirages au hasard sont différents de ceux qui ont servi au réglage.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url'; import os from 'node:os';

// nom, morceau, interprétation, son, église, exigences : temps (% à moins d'un temps), mesure (% à moins de 4 temps), perte (s au plus)
const ESSAIS = [
  ['facile, fonds, acoustique courte', 'facile', { seed: 101 }, { registration: 'fonds' }, { rt60: 1.5 }, {}],
  ['facile, tutti, grande nef 6 s', 'facile', { seed: 102, flottement: 0.12, fautes: 0.03 }, { registration: 'tutti' }, { rt60: 6, direct: 0.3 }, { temps: 85 }],
  ['complète, tutti, fautes et tempo flottant', 'complète', { seed: 103, flottement: 0.15, fautes: 0.05, oublis: 0.03, ajouts: 0.03, vitesse: 0.85 }, { registration: 'tutti' }, { rt60: 4, direct: 0.4 }, {}],
  ['intermédiaire, jeux très doux, orgue en la 435', 'intermédiaire', { seed: 104, flottement: 0.1, fautes: 0.02 }, { registration: 'doux', diapason: 435 }, { rt60: 4, direct: 0.4 }, {}],
  ['moyenne, très lente (travail à 60 %)', 'moyenne', { seed: 105, flottement: 0.15, fautes: 0.05, vitesse: 0.6 }, { registration: 'pleinjeu' }, { rt60: 4, direct: 0.4 }, {}],
  ['Stay, notes tenues et pédale grave, du doux au tutti', 'Stay', { seed: 106, flottement: 0.12, fautes: 0.02 }, { registration: 'crescendo' }, { rt60: 5, direct: 0.35 }, { temps: 80, mesure: 95, perte: 8 }],
  ['Nessun Dorma, arrêts doigts posés puis levés', 'Nessun', { seed: 107, flottement: 0.1, fautes: 0.03, arrets: [{ q: 22, sec: 5, tenu: true }, { q: 70, sec: 9 }, { q: 104, sec: 3 }] }, { registration: 'fonds' }, { rt60: 4, direct: 0.4 }, { temps: 85 }],
  ['personnalisée, ralentit puis accélère', 'personnalisée', { seed: 108, vitesse: 'vague', fautes: 0.03 }, { registration: 'flutes' }, { rt60: 4, direct: 0.4 }, {}],
  ['personnalisée, reprend 5 mesures plus tôt puis saute en avant', 'personnalisée', { seed: 109, flottement: 0.08, fautes: 0.02, sauts: [{ q: 60, vers: 45, sec: 2 }, { q: 115, vers: 139, sec: 2 }] }, { registration: 'fonds' }, { rt60: 4, direct: 0.4 }, { temps: 80, mesure: 85, perte: 14 }],
  ['facile, départ à la mesure 26', 'facile', { seed: 110, de: 75, flottement: 0.1, fautes: 0.03 }, { registration: 'fonds' }, { rt60: 4, direct: 0.4 }, {}],
];
const VITESSES = { vague: (q) => 1 + 0.35 * Math.sin(q / 14) }, JEUX = { crescendo: (t) => (t < 100 ? 'doux' : t < 200 ? 'fonds' : 'tutti') };

if (!isMainThread) {
  const O = await import('./lib/orgue.mjs'), { partition } = await import('./lib/partitions.mjs'), { Tracker } = await import('../docs/js/core/tracker.js');
  const [, m, perf, son, nef] = ESSAIS[workerData], s = partition(m), T = new Tracker(s);
  const jeu = O.interpreter(s, T.tl, { ...perf, vitesse: VITESSES[perf.vitesse] ?? perf.vitesse ?? 1 });
  const a = O.micro(O.eglise(O.tuyaux(jeu, { ...son, registration: JEUX[son.registration] ?? son.registration }), nef));
  T.start(perf.de ?? 0, { sampleRate: O.SR }); let k = 0, n = 0, n1 = 0, n4 = 0, run = 0, pire = 0, fin = null; const tournes = [];
  const pages = s.measures.filter((x, i) => i && i % 9 === 0).map((x) => x.startQ); let avant = perf.de ?? 0, avantV = perf.de ?? 0; const tv = new Map(), te = new Map();
  T.push(a, (u) => {
    const t = ++k * 0.05, v = jeu.verite(t); if (u.state === 'fin') fin ??= t;
    for (const p of pages) { if (avantV < p && v >= p && !tv.has(p)) tv.set(p, t); if (avant < p && u.q >= p && !te.has(p)) te.set(p, t); } avant = u.q; avantV = v;
    if (t < jeu.debut + 0.5 || t > jeu.fin) return; const e = Math.abs(u.q - v); n++; if (e <= 1) n1++; if (e <= 4) n4++; run = e > 4 ? run + 0.05 : 0; pire = Math.max(pire, run);
  });
  for (const [p, t] of tv) tournes.push(te.has(p) ? te.get(p) - t : NaN);
  parentPort.postMessage({ temps: (100 * n1) / n, mesure: (100 * n4) / n, perte: pire, tournes, fin: fin && fin - jeu.fin });
} else {
  let libres = Math.max(2, Math.min(ESSAIS.length, os.availableParallelism() - 2)); const file = [];
  const place = () => new Promise((ok) => { if (libres > 0) { libres--; ok(); } else file.push(ok); }), rend = () => { const f = file.shift(); if (f) f(); else libres++; };
  test('suivi automatique', { concurrency: true }, async (t) => {
    await Promise.all(ESSAIS.map(([nom, , perf, , , x], i) => t.test(nom, async (tt) => {
      await place(); let r;
      try { r = await new Promise((ok, ko) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: i }); w.on('message', ok); w.on('error', ko); }); } finally { rend(); }
      const { temps = 90, mesure = 97, perte = 4 } = x, tn = r.tournes.filter((d) => !perf.sauts).map(Math.abs).sort((a, b) => a - b);
      tt.diagnostic(`à moins d'un temps ${r.temps.toFixed(1)} % | à moins de 4 temps ${r.mesure.toFixed(1)} % | plus longue perte ${r.perte.toFixed(1)} s${tn.length ? ` | passage de page : ${tn[tn.length >> 1].toFixed(2)} s d'écart médian, ${tn.at(-1).toFixed(1)} au pire` : ''}`);
      assert.ok(r.temps >= temps, `${r.temps.toFixed(1)} % à moins d'un temps`); assert.ok(r.mesure >= mesure, `${r.mesure.toFixed(1)} % à moins de 4 temps`); assert.ok(r.perte <= perte, `perdu ${r.perte.toFixed(1)} s`);
      assert.ok(r.fin !== null && r.fin > -1, `fin du morceau : ${r.fin}`);
    })));
  });
}
