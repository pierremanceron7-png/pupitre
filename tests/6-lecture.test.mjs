// Mode Lecture : l'application joue le morceau. On vérifie le son, les notes, et l'accord entre ce qu'on entend et le curseur.
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path';
import { pipeSound, hz, REGISTRATIONS } from '../docs/js/core/pipes.js'; import { buildLoudness, wordsLoudness } from '../docs/js/core/nuances.js'; import { buildPlaylist, partOf } from '../docs/js/core/playlist.js';
import { buildTimeline } from '../docs/js/core/timeline.js'; import { Tracker } from '../docs/js/core/tracker.js'; import { partition, fichiers } from './lib/partitions.mjs'; import { rendre } from './lib/lecture.mjs'; import { tablette, ouvrir } from './lib/tablette.mjs';
const SHOTS = process.env.CAPTURES, photo = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${n}.png`), scale: 'css' }), attendre = (ms) => new Promise((r) => setTimeout(r, ms));

test('chaque tuyau est juste, boucle sans claquement et ne sature pas', () => {
  for (const reg of REGISTRATIONS) for (const [midi, pied] of [[36, true], [50, true], [48, false], [67, false], [91, false]]) {
    const s = pipeSound(reg, pied, midi, 48000), a = Math.round(s.loopStart * 48000), n = s.data.length - a, f = hz(midi) / s.rate, amp = (g) => { let c = 0, d = 0; for (let i = 0; i < n; i++) { const w = (2 * Math.PI * g * i) / 48000; c += s.data[a + i] * Math.cos(w); d += s.data[a + i] * Math.sin(w); } return Math.hypot(c, d) / n; };
    assert.ok(Math.abs(1200 * Math.log2(s.rate)) < 8, 'correction de hauteur infime'); assert.ok(amp(f) > 8 * Math.max(amp(f * 1.03), amp(f * 0.97)), `${reg} ${midi} : fondamentale à sa place`);
    let saut = 0, crete = 0; for (let i = a + 1; i < s.data.length; i++) { saut = Math.max(saut, Math.abs(s.data[i] - s.data[i - 1])); crete = Math.max(crete, Math.abs(s.data[i])); }
    assert.ok(Math.abs(s.data[a] - s.data[s.data.length - 1]) <= saut * 1.05, 'raccord de la boucle'); assert.ok(Math.abs(s.data[a] - s.data[a - 1]) <= saut * 1.3, "raccord de l'attaque"); assert.ok(crete < 2.5 && Number.isFinite(crete)); assert.ok(Math.abs(s.data[0]) < 1e-3);
  }
});
test('la force suit la partition : nuances, soufflets et registration écrite', () => {
  const s = partition('facile'), f = buildLoudness(s), m = (n) => f(s.measures[n - 1].startQ + 0.5); assert.equal(m(1), 1); assert.ok(m(18) < 0.4 && m(25) <= 0.2 && m(38) > 0.85 && m(59) === 1);
  const n = partition('Nessun'), g = buildLoudness(n), k = (x) => g(n.measures[x - 1].startQ + n.measures[x - 1].lenQ / 2); assert.ok(k(3) === 0.3 && k(18) === 0.3 && k(18) < k(22) && k(22) < k(26) && k(26) < k(30) && k(35) === 0.3); assert.equal(wordsLoudness('Péd. + anches', 0.5), null); assert.equal(wordsLoudness('+ Trompettes 8', 0.5), 0.54); assert.equal(wordsLoudness('mf', 0), 0.55);
});
test('toutes les notes de tous les morceaux sont jouées, aucune en plus', () => {
  for (const f of fichiers) {
    const s = partition(f.slice(0, -9)), tl = buildTimeline(s), pl = buildPlaylist(s, tl), joue = new Set(pl.events.map((e) => `${e.onQ}/${e.midi}`)), ecrit = new Set(s.notes.flatMap((n) => [`${n.onQ}/${n.midi}`, ...(n.trill ? [`${n.onQ}/${n.trill}`] : [])]));
    assert.deepEqual([...joue].filter((x) => !ecrit.has(x)), []); assert.deepEqual(s.notes.filter((n) => !joue.has(`${n.onQ}/${n.midi}`)), []); assert.ok(pl.events.every((e) => e.off > e.on));
  }
});
test('mains séparées : chaque partie ne joue que sa portée, et les trois réunies font le morceau entier', () => {
  for (const f of fichiers) {
    const s = partition(f.slice(0, -9)), tl = buildTimeline(s), cles = (n) => `${n.onQ}/${n.midi}`, tout = new Set(buildPlaylist(s, tl).events.map(cles)), reunies = new Set(); assert.equal(s.staves, 3);
    for (const [p, portee] of [['md', 0], ['mg', 1], ['ped', 2]]) {
      const seule = buildPlaylist(s, tl, 'auto', { md: false, mg: false, ped: false, [p]: true }).events, notes = s.notes.filter((n) => n.staff === portee), ecrites = new Set(notes.flatMap((n) => [cles(n), ...(n.trill ? [`${n.onQ}/${n.trill}`] : [])]));
      assert.ok(notes.length && notes.every((n) => partOf(s, n.staff) === p)); assert.deepEqual(new Set(seule.map(cles)), ecrites, `${f} ${p}`); assert.ok(seule.every((e) => e.pied === (p === 'ped'))); seule.forEach((e) => reunies.add(cles(e)));
    }
    assert.deepEqual(reunies, tout);
  }
});
test('le son rendu est reconnu par le suivi automatique : bonnes notes, bon moment', async () => {
  const E = [['complète', 111, 30, 1], ['Nessun', 60, 30, 1], ['Stay', 0, 35, 1], ['facile', 0, 20, 2]], R = await rendre(E.map(([m, de, sec, vitesse]) => ({ fichier: fichiers.find((x) => x.includes(m)), de, sec, vitesse })));
  E.forEach(([m, de, , v], i) => {
    const T = new Tracker(partition(m)), t0 = T.tl.toSec(de), ec = []; let k = 0; T.start(de, { sampleRate: 16000, speed: v }); T.push(R[i].son, (u) => { if (++k * 0.05 > 4) ec.push(Math.abs(u.q - T.tl.toQ(t0 + k * 0.05 * v))); });
    assert.ok(ec.filter((x) => x <= 1).length / ec.length > 0.95, m); assert.ok(R[i].crete < 0.99, `${m} sature : ${R[i].crete}`); assert.ok(Math.max(...R[i].fort) > 0.02, `${m} trop faible`);
  });
});
test("dans l'application : départ, accord du curseur et du son, tempo, toucher, pause, arrière-plan", async () => {
  const A = await tablette(), { page } = A;
  try {
    // On note l'heure exacte où chaque tuyau parle.
    await page.evaluate(() => { window.__notes = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w) { const o = this.context.getOutputTimestamp(); window.__notes.push({ quand: o.performanceTime + (w - o.contextTime) * 1000, vu: performance.now() }); return s.call(this, w); }; });
    await ouvrir(page, 'facile'); await photo(page, 'lecture-avant'); await page.locator('#mode-lecture').tap(); assert.equal(await page.locator('#play-txt').textContent(), 'Entendre'); assert.ok(await page.locator('#tempo-box').isVisible());
    await page.evaluate(() => { for (let i = 0; i < 60; i++) document.getElementById('faster').click(); }); assert.equal(await page.locator('#bpm').textContent(), '120');
    const t0 = Date.now(); await page.locator('#play').tap(); await page.waitForFunction(() => window.__notes.length > 0, null, { timeout: 15000 }); const pret = Date.now() - t0;
    // Heure où l'affichage passe à chaque mesure, comparée à l'heure des attaques (mesures de 3 noires à 120 = 1,5 s).
    const vues = await page.evaluate(() => new Promise((ok) => { const v = []; let m = ''; const f = () => { const x = document.getElementById('m-now').textContent; if (x !== m) { m = x; v.push([+x, performance.now()]); } if (+x >= 6) ok(v); else requestAnimationFrame(f); }; f(); }));
    const ecarts = await page.evaluate((v) => v.filter(([m]) => m > 1).map(([, t]) => Math.min(...window.__notes.map((n) => Math.abs(n.quand - t)))), vues); assert.ok(Math.max(...ecarts) < 60, `curseur et son : ${ecarts.map(Math.round)} ms`); const duree = (vues.at(-1)[1] - vues[1][1]) / (vues.at(-1)[0] - vues[1][0]); assert.ok(Math.abs(duree - 1500) < 40, `mesure de ${duree} ms`);
    assert.equal(await page.evaluate(() => window.__notes.filter((n) => n.quand < n.vu - 5).length), 0, 'aucune note en retard'); await photo(page, 'lecture');
    // Deux fois plus lent, en direct
    await page.evaluate(() => { for (let i = 0; i < 60; i++) document.getElementById('slower').click(); }); await attendre(1200); const m0 = +(await page.locator('#m-now').textContent()); await attendre(6000); assert.ok(Math.abs(+(await page.locator('#m-now').textContent()) - m0 - 2) <= 1);
    // Toucher une mesure plus loin : la lecture y continue
    const b = await page.evaluate(() => { const r = document.querySelector('.page.on #m13').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await page.touchscreen.tap(...b); await page.waitForFunction(() => document.getElementById('m-now').textContent === '14', null, { timeout: 1500 });
    // Jeux changés pendant la lecture, sans quitter la place
    await page.locator('#open-set').tap(); await photo(page, 'lecture-reglages'); await page.locator('fieldset[data-key=jeux] button', { hasText: 'Doux' }).tap(); await page.locator('#settings .btn.primary').tap(); await attendre(500); assert.ok(['14', '15'].includes(await page.locator('#m-now').textContent()));
    // Pause : plus aucune note ; reprise au même endroit
    await page.locator('#play').tap(); await attendre(400); const n1 = await page.evaluate(() => window.__notes.length), mp = await page.locator('#m-now').textContent(); await attendre(1500); assert.equal(await page.evaluate(() => window.__notes.length), n1); assert.equal(await page.locator('#m-now').textContent(), mp); assert.equal(await page.locator('#play-txt').textContent(), 'Reprendre');
    await page.locator('#prev-m').tap(); await page.waitForFunction((m) => document.getElementById('m-now').textContent === String(m - 1), +mp, { timeout: 1500 }); await page.locator('#play').tap(); await page.waitForFunction((n) => window.__notes.length > n, n1, { timeout: 5000 });
    // L'application passe à l'arrière-plan : elle se tait
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; }); await attendre(200); assert.equal(await page.locator('#play-txt').textContent(), 'Reprendre');
    // Un morceau s'ouvre toujours en mode Tempo : pas de son par surprise à l'église
    await page.locator('#back-lib').tap(); await ouvrir(page, 'facile'); assert.equal(await page.locator('#mode-tempo').getAttribute('aria-pressed'), 'true');
    // Jusqu'à la fin, à toute vitesse
    await page.locator('#mode-lecture').tap(); await page.evaluate(() => { for (let i = 0; i < 180; i++) document.getElementById('faster').click(); }); for (let i = 0; i < 6; i++) { await page.keyboard.press('PageDown'); await attendre(120); } const f = await page.evaluate(() => { const r = [...document.querySelectorAll('.page.on g.measure')].at(-2).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await page.touchscreen.tap(...f); await page.locator('#play').tap(); await page.waitForFunction(() => document.getElementById('play-txt').textContent === 'Entendre' && document.getElementById('m-now').textContent === '59', null, { timeout: 15000 });
    assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []); console.log(`# premier son après ${pret} ms, écart curseur/son ${ecarts.map(Math.round)} ms`);
  } finally { await A.close(); }
});

test("dans l'application : mains séparées, allumées et éteintes pendant la lecture", async () => {
  const A = await tablette(), { page } = A, s = partition('personnalisée'), de = { md: 0, mg: 1, ped: 2 };
  const portees = async (depuis) => { const j = await page.evaluate((n) => window.__joue.slice(n), depuis), v = new Set(); for (const e of j) for (const n of s.notes) if (n.onQ === e.onQ && n.midi === e.midi) v.add(n.staff); return [j, [...v].sort()]; };
  try {
    await page.evaluate(async () => { const { Organ } = await import('/js/player.js'); window.__joue = []; window.__coupe = []; const p = Organ.prototype.press, c = Organ.prototype.cut; Organ.prototype.press = function (e, w) { window.__joue.push({ onQ: e.onQ, midi: e.midi, pied: e.pied, t: performance.now() }); return p.call(this, e, w); }; Organ.prototype.cut = function (v, n) { window.__coupe.push({ onQ: v.e.onQ, midi: v.e.midi, pied: v.e.pied }); return c.call(this, v, n); }; });
    await ouvrir(page, 'personnalisée'); assert.ok(!(await page.locator('#parts').isVisible())); await page.locator('#mode-lecture').tap(); assert.ok(await page.locator('#parts').isVisible()); await page.evaluate(() => { for (let i = 0; i < 60; i++) document.getElementById('faster').click(); });
    // Les trois boutons sont assez grands pour un doigt, et rien ne sort de l'écran.
    for (const p of ['mg', 'md', 'ped']) { const b = await page.locator(`#part-${p}`).boundingBox(); assert.ok(b.height >= 44 && b.width >= 48, `${p} ${b.width}x${b.height}`); } const bas = await page.locator('#play').boundingBox(); assert.ok(bas.y + bas.height <= 800);
    // Main droite seule, mesures 9 et suivantes (les trois parties y jouent)
    const b = await page.evaluate(() => { const r = document.querySelector('.page.on #m8').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await page.touchscreen.tap(...b); await page.locator('#part-mg').tap(); await page.locator('#part-ped').tap(); await page.locator('#play').tap(); await page.waitForFunction(() => window.__joue.length >= 3, null, { timeout: 12000 }); await photo(page, 'mains-md');
    let [j, v] = await portees(0); assert.ok(j.length >= 3); const attendues = new Set(s.notes.filter((n) => n.staff === 0).map((n) => `${n.onQ}/${n.midi}`)); assert.ok(j.every((e) => attendues.has(`${e.onQ}/${e.midi}`)), 'main droite seule'); assert.equal(await page.evaluate(() => window.__coupe.length), 0);
    // La pédale puis la main gauche rentrent en cours de route, sans couper la main droite ni déplacer le curseur
    const n1 = j.length, m1 = +(await page.locator('#m-now').textContent()); await page.locator('#part-mg').tap(); await page.waitForFunction((n) => window.__joue.length > n, n1, { timeout: 1500 }); await page.locator('#part-ped').tap(); await page.waitForFunction((n) => window.__joue.slice(n).some((e) => e.pied), n1, { timeout: 12000 }); [j, v] = await portees(n1); assert.deepEqual(v, [0, 1, 2]); assert.equal(await page.evaluate(() => window.__coupe.length), 0); assert.ok(+(await page.locator('#m-now').textContent()) - m1 <= 6);
    // On éteint la main droite : seules ses notes sont coupées, et elle ne joue plus
    await page.locator('#part-md').tap(); await attendre(50); const n2 = await page.evaluate(() => window.__joue.length); await attendre(4000); [j] = await portees(n2); const autres = new Set(s.notes.filter((n) => n.staff > 0).map((n) => `${n.onQ}/${n.midi}`)); assert.ok(j.length && j.every((e) => autres.has(`${e.onQ}/${e.midi}`))); assert.ok((await page.evaluate(() => window.__coupe)).every((e) => attendues.has(`${e.onQ}/${e.midi}`)));
    // Tout éteint : silence, avec une explication ; le curseur continue
    await page.locator('#part-mg').tap(); await page.locator('#part-ped').tap(); assert.match(await page.locator('#banner').textContent(), /Aucune partie/); const n3 = await page.evaluate(() => window.__joue.length), m3 = +(await page.locator('#m-now').textContent()); await attendre(4000); assert.equal(await page.evaluate(() => window.__joue.length), n3); assert.ok(+(await page.locator('#m-now').textContent()) > m3);
    // Un autre morceau repart avec toutes les parties
    await page.locator('#back-lib').tap(); await ouvrir(page, 'Nessun'); await page.locator('#mode-lecture').tap(); for (const p of ['mg', 'md', 'ped']) assert.equal(await page.locator(`#part-${p}`).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
  } finally { await A.close(); }
});
