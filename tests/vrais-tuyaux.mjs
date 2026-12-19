// Même vérification, mais avec de vrais tuyaux enregistrés dans l'église d'Oloron-Sainte-Marie
// (échantillons présents sur ce PC seulement). Lancer : npm run test:orgue
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url';
import { disponible, vraisTuyaux } from './lib/vrais-tuyaux.mjs';
const ESSAIS = [
  ['facile, grand choeur', 'facile', { seed: 201, flottement: 0.1, fautes: 0.03 }, 'grand choeur', null],
  ['complète, grand choeur, nef réverbérante', 'complète', { seed: 202, flottement: 0.12, fautes: 0.04, vitesse: 0.85 }, 'grand choeur', { rt60: 4, direct: 0.5 }],
  ['Stay, flûte seule du Récit', 'Stay', { seed: 203, flottement: 0.1, fautes: 0.02 }, 'récit doux', null],
  ['Nessun Dorma, fonds, deux arrêts', 'Nessun', { seed: 204, flottement: 0.12, fautes: 0.03, arrets: [{ q: 40, sec: 6, tenu: true }, { q: 90, sec: 8 }] }, 'fonds 8', null],
  ['personnalisée, reprise 4 mesures plus tôt', 'personnalisée', { seed: 205, flottement: 0.1, fautes: 0.03, sauts: [{ q: 75, vers: 63, sec: 2.5 }] }, 'fonds 8', { rt60: 3, direct: 0.6 }],
  ['intermédiaire, lente, fautes', 'intermédiaire', { seed: 206, flottement: 0.15, fautes: 0.06, oublis: 0.04, vitesse: 0.7 }, 'grand choeur', null],
];
if (!isMainThread) {
  const O = await import('./lib/orgue.mjs'), { partition } = await import('./lib/partitions.mjs'), { Tracker } = await import('../docs/js/core/tracker.js');
  const [, m, perf, plan, nef] = ESSAIS[workerData], s = partition(m), T = new Tracker(s), jeu = O.interpreter(s, T.tl, perf); let a = vraisTuyaux(jeu, plan); if (nef) a = O.eglise(a, nef); a = O.micro(a);
  T.start(0, { sampleRate: O.SR }); let k = 0, n = 0, n1 = 0, n4 = 0, run = 0, pire = 0, ms = 0;
  let t0 = performance.now(); T.push(a, (u) => { const t = ++k * 0.05, v = jeu.verite(t); if (t < jeu.debut + 0.5 || t > jeu.fin) return; const e = Math.abs(u.q - v); n++; if (e <= 1) n1++; if (e <= 4) n4++; run = e > 4 ? run + 0.05 : 0; pire = Math.max(pire, run); }); ms = (performance.now() - t0) / k;
  parentPort.postMessage([(100 * n1) / n, (100 * n4) / n, pire, ms]);
} else if (!disponible) console.log("Échantillons d'orgue absents : essai sauté.");
else {
  const R = await Promise.all(ESSAIS.map((_, i) => new Promise((ok, ko) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: i }); w.on('message', ok); w.on('error', ko); })));
  let bad = 0; R.forEach((r, i) => { const ok = r[0] >= 80 && r[1] >= 93 && r[2] <= 10; bad += !ok; console.log(`${ok ? '✔' : '✖'} ${ESSAIS[i][0].padEnd(44)} à moins d'un temps ${r[0].toFixed(1)} % | de 4 temps ${r[1].toFixed(1)} % | plus longue perte ${r[2].toFixed(1)} s | ${r[3].toFixed(1)} ms de calcul par 50 ms`); }); process.exitCode = bad ? 1 : 0;
}
