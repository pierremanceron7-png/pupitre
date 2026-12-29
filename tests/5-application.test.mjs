// L'application entière, dans Chrome, au format de la Galaxy Tab A9+.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { tablette, ouvrir } from './lib/tablette.mjs'; import * as O from './lib/orgue.mjs'; import { partition, DIR, fichiers } from './lib/partitions.mjs';
import { disponible, vraisTuyaux } from './lib/vrais-tuyaux.mjs'; import { buildTimeline } from '../docs/js/core/timeline.js'; import { measureAt } from '../docs/js/core/score.js';
const mesure = (p) => p.locator('#m-now').textContent(), attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const mesureEst = (p, n) => p.waitForFunction((x) => document.getElementById('m-now').textContent === x, String(n), { timeout: 3000 });
const vus = (p) => p.evaluate(() => [...document.querySelectorAll('.page.on g.measure')].map((m) => +m.id.slice(1) + 1));
const SHOTS = process.env.CAPTURES; const photo = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${n}.png`) });

test('application', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('mode Tempo : départ en touchant une mesure, pages tournées en avance jusqu\'à la fin', async () => {
      const A = await tablette(), { page } = A;
      try {
        await ouvrir(page, 'facile'); const premiere = await vus(page); assert.ok(premiere.length >= 4 && premiere[0] === 1);
        const b = await page.evaluate(() => { const r = document.querySelector('.page.on #m4').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
        await page.touchscreen.tap(...b); await mesureEst(page, 5); await photo(page, 'depart');
        // tempo poussé au maximum pour parcourir le morceau en une minute
        await page.evaluate(() => { for (let i = 0; i < 180; i++) document.getElementById('faster').click(); }); assert.equal(await page.locator('#bpm').textContent(), '240');
        await page.locator('#play').tap(); await attendre(120); assert.ok(await page.locator('#count').isVisible());
        const journal = []; const fin = Date.now() + 75000; let derniere = '';
        while (Date.now() < fin) { const e = await page.evaluate(() => ({ m: +document.getElementById('m-now').textContent, p: [...document.querySelectorAll('.page.on g.measure')].map((x) => +x.id.slice(1) + 1), run: document.getElementById('stand').classList.contains('running') })); const k = `${e.m}/${e.p[0]}`; if (k !== derniere) journal.push(e); derniere = k; if (!e.run) break; await attendre(30); }
        const der = journal.at(-1); assert.equal(der.m, 59); assert.ok(der.p.includes(59));
        for (const e of journal) assert.ok(e.p.includes(e.m) || e.p[0] === e.m + 1, `mesure ${e.m} jouée, page ${e.p[0]}-${e.p.at(-1)} affichée`);
        assert.ok(journal.some((e) => e.p[0] === e.m + 1), 'la page doit tourner un peu avant la fin'); const vues = new Set(journal.map((e) => e.m)); assert.deepEqual(Array.from({ length: 55 }, (_, i) => i + 5).filter((m) => !vues.has(m)), [], 'mesures jamais affichées');
        assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
      } finally { await A.close(); }
    }),
    t.test('mode Tempo : pause, recul, tempo en direct, balayage, pupitre mémorisé', async () => {
      const A = await tablette(), { page } = A;
      try {
        await ouvrir(page, 'moyenne'); await page.locator('#faster').tap(); assert.equal(await page.locator('#bpm').textContent(), '61');
        await page.locator('#play').tap(); await attendre(7500); await page.locator('#play').tap(); const m = +(await mesure(page)); assert.ok(m >= 2, `mesure ${m}`); await attendre(1200); assert.equal(+(await mesure(page)), m);
        await page.locator('#prev-m').tap(); await mesureEst(page, m - 1);
        const av = await vus(page); await page.mouse.move(900, 400); await page.mouse.down(); await page.mouse.move(500, 410, { steps: 4 }); await page.mouse.up(); await attendre(250); const ap = await vus(page); assert.ok(ap[0] > av[0], 'le balayage tourne la page');
        for (const [nom, ok] of [['Très grande', 'grande'], ['Petite', 'petite']]) { await page.locator('#open-set').tap(); await page.locator('.choice button', { hasText: new RegExp(`^${nom}$`) }).tap(); await page.locator('#settings .btn').tap(); await page.waitForFunction(() => document.querySelectorAll('.page.on g.measure').length > 0); await attendre(1500); await photo(page, `taille-${ok}`); }
        await page.locator('#open-set').tap(); await page.locator('.choice button', { hasText: 'Nuit' }).tap(); await page.locator('#settings .btn').tap(); await attendre(300); await photo(page, 'nuit');
        await page.locator('#back-lib').tap(); await ouvrir(page, 'moyenne'); assert.equal(await page.locator('#bpm').textContent(), '61');
        assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
      } finally { await A.close(); }
    }),
    t.test('mode Écoute : le micro entend l\'orgue, le curseur suit et la page tourne', async (tt) => {
      const s = partition('facile'), tl = buildTimeline(s), jeu = O.interpreter(s, tl, { a: 66, seed: 301, flottement: 0.1, fautes: 0.02, attente: 5, arrets: [{ q: 30, sec: 4, tenu: true }] });
      const a = O.micro(disponible ? vraisTuyaux(jeu, 'grand choeur') : O.eglise(O.tuyaux(jeu), { rt60: 4 }), { niveau: 0.05 }), wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pupitre-')), 'orgue.wav');
      const b = Buffer.alloc(44 + a.length * 6); b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(a.length * 6, 40);
      for (let i = 0; i < a.length * 3; i++) { const j = Math.floor(i / 3), f = (i % 3) / 3; b.writeInt16LE(Math.round(32000 * (a[j] * (1 - f) + (a[j + 1] ?? 0) * f)), 44 + 2 * i); } fs.writeFileSync(wav, b);
      const A = await tablette({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`] }), { page } = A;
      try {
        await ouvrir(page, 'facile'); await page.locator('#mode-ecoute').tap(); await page.locator('#play').tap(); await page.waitForFunction(() => /À l'écoute/.test(document.getElementById('banner').textContent)); const t0 = Date.now() - 200; await photo(page, 'ecoute-attente');
        let n = 0, ok = 0, tourne = null; const ecarts = []; const pageUne = await vus(page);
        while ((Date.now() - t0) / 1000 < jeu.fin - 1) { const t1 = (Date.now() - t0) / 1000, m = +(await mesure(page)), v = measureAt(s, jeu.verite(t1)) + 1; if (t1 > 6) { n++; ok += Math.abs(m - v) <= 1; if (Math.abs(m - v) > 1) ecarts.push(`${t1.toFixed(0)}s:${m}/${v}`); } const p = await vus(page); if (!tourne && p[0] > pageUne.at(-1)) { tourne = { m, v }; await photo(page, 'ecoute-tournee'); } await attendre(200); }
        tt.diagnostic(`mesure affichée juste (à une près) ${(100 * ok / n).toFixed(1)} % du temps ; page tournée à la mesure ${tourne?.v} (dernière de la page : ${pageUne.at(-1)})`);
        assert.ok(ok / n > 0.95, ecarts.join(' ')); assert.ok(tourne && Math.abs(tourne.v - pageUne.at(-1)) <= 1, JSON.stringify(tourne)); assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
      } finally { await A.close(); fs.rmSync(path.dirname(wav), { recursive: true, force: true }); }
    }),
    t.test('bouton « Ajouter des partitions » : explorateur de fichiers, jamais l\'appareil photo', async () => {
      const A = await tablette(), { page, ctx } = A, f = fichiers.find((x) => x.includes('facile')), xml = fs.readFileSync(path.join(DIR, f), 'utf8'), ajoutes = (p, n) => p.waitForFunction((k) => document.querySelectorAll('#pieces .more').length === k, n, { timeout: 5000 });
      try {
        // 1. Chrome récent : accès direct aux fichiers (annulation, puis deux fichiers)
        await ctx.addInitScript(([nom, txt]) => { if (window.name === 'ancien') { delete window.showOpenFilePicker; return; } window.__appels = []; window.showOpenFilePicker = async (o) => { window.__appels.push(o); if (window.__appels.length === 1) throw new DOMException('annulé', 'AbortError'); return ['A ', 'B '].map((k) => ({ getFile: async () => new File([txt], k + nom) })); }; }, [f, xml]);
        await page.reload(); await page.waitForSelector('#pieces .open'); await page.locator('#add').tap(); await attendre(200); assert.equal(await page.locator('#pieces .more').count(), 0);
        await page.locator('#add').tap(); await ajoutes(page, 2); assert.deepEqual(await page.evaluate(() => window.__appels.at(-1)), { multiple: true });
        // 2. Refus du navigateur : on retombe sur le champ fichier au toucher suivant
        await page.evaluate(() => { window.showOpenFilePicker = async () => { throw new DOMException('refus', 'SecurityError'); }; }); await page.locator('#add').tap(); await page.waitForFunction(() => /encore une fois/.test(document.getElementById('lib-note').textContent));
        let [choix] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator('#add').tap()]); assert.ok(choix.isMultiple()); await choix.setFiles([{ name: 'C.musicxml', mimeType: 'application/octet-stream', buffer: Buffer.from(xml) }]); await ajoutes(page, 3);
        // 3. Chrome plus ancien : champ fichier d'emblée ; ce type-là fait écarter l'appareil photo par Chrome Android
        await page.evaluate(() => { window.name = 'ancien'; }); await page.reload(); await page.waitForSelector('#pieces .open'); assert.equal(await page.evaluate(() => typeof window.showOpenFilePicker), 'undefined');
        [choix] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator('#add').tap()]); const accept = (await page.locator('#file').getAttribute('accept')).split(','); assert.ok(accept.includes('application/octet-stream') && !accept.some((a) => /image|video|audio|\*/.test(a)));
      } finally { await A.close(); }
    }),
    t.test('un identifiant tiré au hasard par la gravure ne bloque pas le suivi', async () => {
      const A = await tablette(), { page, ctx } = A;
      try {
        await ctx.route('**/js/engrave-worker.js', async (r) => { const x = await r.fetch(), t = await x.text(); await r.fulfill({ response: x, body: `const vrai = self.postMessage.bind(self); self.postMessage = (d, ...a) => vrai(d.type === 'page' && d.index === 0 ? { ...d, svg: d.svg.replace('</svg>', '<g id="m4821937"></g></svg>') } : d, ...a);\n${t}` }); });
        await page.reload(); await page.waitForSelector('#pieces .open'); await ouvrir(page, 'facile'); assert.ok(await page.evaluate(() => !!document.querySelector('.page.on #m4821937')), 'identifiant piégé présent');
        await page.locator('#mode-lecture').tap(); await page.locator('#play').tap(); await mesureEst(page, 2).catch(() => {}); await attendre(500); assert.ok(await page.locator('.cursor').isVisible()); assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
      } finally { await A.close(); }
    }),
    t.test('installation, fonctionnement sans Internet, ajout de partitions', async () => {
      const A = await tablette({ sw: 'allow' }), { page, ctx } = A;
      try {
        await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 });
        const cdp = await ctx.newCDPSession(page), inst = await cdp.send('Page.getInstallabilityErrors'); assert.deepEqual(inst.installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
        A.server.closeAllConnections?.(); await new Promise((r) => A.server.close(r)); await page.reload(); await page.waitForSelector('#library');   // plus de serveur du tout
        await page.locator('#file').setInputFiles([path.join(DIR, fichiers.find((f) => f.includes('Stay'))), path.join(DIR, '..', 'package.json')]); await page.waitForFunction(() => /non ajouté/.test(document.getElementById('lib-note').textContent));
        await ouvrir(page, 'Stay'); assert.ok((await vus(page)).length > 4); assert.equal(await page.evaluate(async () => (await navigator.storage.estimate()).usage > 5e6), true);
        // Chrome de test refuse le verrou d'écran : on vérifie que l'application le demande bien.
        await page.addInitScript(() => { WakeLock.prototype.request = async (type) => { window.__veille = type; return { released: false, release: async () => {} }; }; });
        await page.reload(); await page.waitForFunction(() => document.querySelector('#pieces .more')); await ouvrir(page, 'Stay');
        assert.equal(await page.evaluate(() => window.__veille), 'screen', "l'écran doit rester allumé dès l'ouverture d'un morceau");
        // Lecture sonore, toujours sans serveur
        await page.evaluate(() => { window.__n = 0; const f = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w) { window.__n++; return f.call(this, w); }; }); await page.locator('#mode-lecture').tap(); await page.locator('#play').tap(); await page.waitForFunction(() => window.__n > 4 && +document.getElementById('m-now').textContent >= 2, null, { timeout: 15000 });
      } finally { await A.browser.close(); }
    }),
  ]);
});
