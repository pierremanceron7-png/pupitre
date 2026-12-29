// PDF d'origine : reconnu, relié au MusicXML, affiché tel quel, et suivi par les trois modes.
// Les PDF d'essai (scores/pdf/) sont sous droits : ils restent sur ce PC. Sans eux, ces essais sont sautés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanLink, packProject, unpackProject } from '../docs/js/core/project.js';
import { toAnchor, fromAnchor } from '../docs/js/core/anchor.js';
import { tablette } from './lib/tablette.mjs';

const P = 'scores/pdf/', skip = ['original', 'v8', 'nessun', 'numerise'].every((f) => fs.existsSync(`${P}${f}.pdf`)) ? false : 'PDF d’essai absents';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms)), CAUTION = 'scores/No Time For Caution complète.musicxml';
const photo = (page, nom) => process.env.CAPTURES && page.screenshot({ path: `${process.env.CAPTURES}/${nom}.png`, scale: 'css' });
const note = (page) => page.locator('#lib-note').textContent();
async function ajouter(page, fichiers) { await page.locator('#file').setInputFiles(fichiers); await page.waitForFunction(() => /relié|non ajouté|Projet ouvert/.test(document.getElementById('lib-note').textContent), null, { timeout: 60000 }); return note(page); }
async function ouvrirPdf(page) { await page.locator('#pieces li', { hasText: "PDF d'origine" }).locator('.open').first().tap(); await page.waitForFunction(() => !document.getElementById('stand').hidden && !document.getElementById('play').disabled && document.querySelector('.page.on canvas'), null, { timeout: 30000 }); await attendre(400); }
const lien = (page) => page.evaluate(async () => { const s = await import('/js/store.js'); const [id] = await s.pdfIds(); return (await s.loadPdf(id)).link; });
const propres = (A) => A.errors.filter((x) => !/Service Worker/.test(x));

for (const [nom, pdf, partition, pages, mini] of [["l'original, au milieu d'un recueil de 25 pages", 'original', CAUTION, [17, 25], 90], ['la version v8', 'v8', CAUTION, [1, 10], 92], ['Nessun Dorma', 'nessun', 'scores/Nessun Dorma orgue corrige.musicxml', [2, 3], 78], ["une numérisation de l'original (images)", 'numerise', CAUTION, [1, 9], 85]]) {
  test(`reconnaît ${nom}`, { skip }, async () => {
    const A = await tablette(), { page } = A;
    try {
      assert.match(await ajouter(page, [`${P}${pdf}.pdf`, partition]), /relié/); const l = await lien(page); assert.deepEqual(cleanLink(l), l);
      assert.deepEqual([l.pages[0].n, l.pages.at(-1).n], pages); assert.ok(l.note >= mini, `${l.note} %`); assert.ok(l.mesures.every(Boolean), 'toutes les mesures ont une place');
      let avant = [-1, -1, -1]; for (const m of l.mesures) { assert.ok(m.pts.every((x, i) => x > m.x0 && x <= m.x1 + 1 && (!i || x > m.pts[i - 1])), JSON.stringify(m)); const ici = [m.p, m.s, m.x0]; assert.ok(ici[0] > avant[0] || (ici[0] === avant[0] && (ici[1] > avant[1] || (ici[1] === avant[1] && ici[2] > avant[2]))), 'mesures dans l’ordre'); avant = ici; }
      assert.deepEqual(propres(A), []);
    } finally { await A.close(); }
  });
}

test('un PDF étranger, abîmé ou sans portées est refusé sans rien abîmer', { skip }, async () => {
  const A = await tablette(), { page } = A, pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });
  try {
    const autre = await A.ctx.newPage(); await autre.setContent('<h1>Programme du concert</h1><p>Un texte sans musique.</p>'); const texte = await autre.pdf(); await autre.close();
    await page.addInitScript(() => { delete window.showOpenFilePicker; }); await page.reload(); await page.waitForSelector('#pieces li');
    assert.match(await ajouter(page, [pdf('vide.pdf', Buffer.from('%PDF-1.4\nabîmé'))]), /PDF illisible/);
    await page.locator('#add').evaluate(() => { document.getElementById('lib-note').textContent = ''; }); assert.match(await ajouter(page, [pdf('programme.pdf', texte)]), /aucune portée reconnue/);
    // Un PDF désigné à la main pour un morceau qui n'est pas le sien
    await page.locator('#file').setInputFiles('scores/Stay orgue corrige.musicxml'); await page.waitForFunction(() => document.querySelector('#pieces .more')); await page.locator('#pieces .more').first().tap(); assert.match(await page.locator('#pm-pdf').textContent(), /^Ajouter le PDF/);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#pm-pdf').tap()]); await fc.setFiles(`${P}nessun.pdf`); await page.waitForFunction(() => /ne contient pas les notes/.test(document.getElementById('lib-note').textContent), null, { timeout: 40000 });
    assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).pdfIds()).length), 0); assert.deepEqual(propres(A), []);
  } finally { await A.close(); }
});

test('page affichée à l’identique, portrait et paysage ; tourne, toucher, Lecture et annotations', { skip }, async () => {
  const A = await tablette({ portrait: true }), { page } = A;
  try {
    await ajouter(page, [CAUTION, `${P}original.pdf`]); await ouvrirPdf(page);
    // Portrait : une page d'écran = une page du PDF, comparée pixel par pixel au même rendu fait à part
    await page.keyboard.press('PageDown'); await attendre(900); const ecart = await page.evaluate(async () => {
      const s = await import('/js/store.js'), { openPdf } = await import('/js/pdf.js'), [id] = await s.pdfIds(), r = await s.loadPdf(id), doc = await openPdf(r.bytes), p = await doc.getPage(18), c = document.querySelector('.page.on canvas'), L = r.link.pages, M = 0.012 * r.link.w;
      const x0 = Math.min(...L.map((k) => k.boite[0])) - M, x1 = Math.max(...L.map((k) => k.boite[2])) + M, k = c.width / (x1 - x0), d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
      await p.render({ canvas: d, canvasContext: d.getContext('2d'), viewport: p.getViewport({ scale: (k * r.link.w) / p.getViewport({ scale: 1 }).width, offsetX: -x0 * k, offsetY: -(L[1].boite[1] - M) * k }) }).promise;
      const f = document.createElement('canvas'); f.width = c.width; f.height = c.height; const g = f.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, f.width, f.height); g.drawImage(c, 0, 0); const a = g.getImageData(0, 0, f.width, f.height).data, b = d.getContext('2d').getImageData(0, 0, f.width, f.height).data; let noirA = 0, noirB = 0, faux = 0;
      // Toute encre franche de l'un a de l'encre à un pixel près dans l'autre, et inversement.
      const W = f.width, pres = (t, i) => { for (const dy of [-W, 0, W]) for (const dx of [-1, 0, 1]) if (t[(i + dy + dx) * 4 + 1] < 215) return true; return false; };
      for (let i = W + 1; i < W * (f.height - 1) - 1; i++) { if (a[i * 4 + 1] < 90) { noirA++; if (!pres(b, i)) faux++; } if (b[i * 4 + 1] < 90) { noirB++; if (!pres(a, i)) faux++; } } return { noirA, noirB, faux, lignes: r.link.pages[1].sys.length };
    }); assert.ok(ecart.noirB > 10000, JSON.stringify(ecart)); assert.ok(ecart.faux < ecart.noirB * 0.0005, JSON.stringify(ecart)); assert.equal(ecart.lignes, 5);
    // Toucher la 3e ligne de la page 18 : mesure 13. Le cadre de départ s'y place.
    const l = await lien(page), place = (mi) => page.evaluate(([m, L]) => { const c = document.querySelector('.page.on canvas'), r = c.getBoundingClientRect(), M = 0.012 * L.w, x0 = Math.min(...L.pages.map((k) => k.boite[0])) - M, x1 = Math.max(...L.pages.map((k) => k.boite[2])) + M, k = r.width / (x1 - x0), P = L.pages[m.p]; return [r.x + ((m.x0 + m.x1) / 2 - x0) * k, r.y + ((P.sys[m.s][0][0] + P.sys[m.s].at(-1)[1]) / 2 - (P.boite[1] - M)) * k]; }, [l.mesures[mi], l]);
    await page.touchscreen.tap(...(await place(12))); await attendre(200); assert.equal(await page.locator('#m-now').textContent(), '13'); assert.ok(await page.locator('.start-mark').isVisible());
    // Annotation sur le PDF : elle garde sa note en paysage, et dans la partition redessinée
    await page.locator('#annotate').tap(); await page.locator('[data-tool=texte]').tap(); const c13 = await place(13); await page.touchscreen.tap(c13[0], c13[1] - 40); await page.locator('#chips button', { hasText: '4' }).tap(); await page.waitForSelector('.page.on .annot text'); await page.locator('#edit-done').tap();
    await page.setViewportSize({ width: 1280, height: 800 }); await attendre(2500); assert.equal(await page.locator('.page.on .annot text').count(), 1); await photo(page, 'pdf-paysage');
    // Tempo rapide : les vues se tournent toutes seules, dans l'ordre, sans jamais perdre le curseur
    await page.evaluate(() => { for (let i = 0; i < 180; i++) document.getElementById('faster').click(); }); await page.locator('#play').tap(); const vues = await page.evaluate(() => new Promise((ok) => { const V = [], t0 = performance.now(); let sans = 0, n = 0; const f = () => { const m = +document.getElementById('m-now').textContent, y = document.querySelector('.page.on canvas')?.style.height, c = document.querySelector('.cursor'); if (document.getElementById('stand').classList.contains('running') && document.getElementById('play-txt').textContent === 'Pause') { n++; if (c.hidden) sans++; } if (V.at(-1)?.[0] !== m) V.push([m, y]); if (m >= 30 || performance.now() - t0 > 26000) ok({ V, sans, n }); else requestAnimationFrame(f); }; f(); }));
    assert.ok(vues.V.length >= 16 && vues.V.every(([m], i) => !i || m === vues.V[i - 1][0] + 1), JSON.stringify(vues.V.map((v) => v[0]))); await page.locator('#play').tap();
    // Lecture, main gauche muette : sa portée pâlit, les autres non
    await page.locator('#mode-lecture').tap(); await page.locator('#part-mg').tap(); assert.ok(await page.locator('.page.on .v-mg').first().isVisible()); assert.ok(!(await page.locator('.page.on .v-md').first().isVisible())); await page.locator('#play').tap(); await page.waitForFunction(() => document.getElementById('stand').classList.contains('running') && !document.querySelector('.cursor').hidden, null, { timeout: 8000 }); await attendre(1500); await photo(page, 'pdf-lecture'); await page.locator('#play').tap();
    // Réglages : revenir à la partition redessinée, puis au PDF
    await page.locator('#open-set').tap(); await page.locator('[data-key=vue] button', { hasText: 'Redessinée' }).tap(); await page.locator('#settings .btn.primary').tap(); await page.waitForSelector('.page.on g.measure', { timeout: 20000 }); assert.equal(await page.locator('.page canvas').count(), 0);
    await page.locator('#open-set').tap(); await page.locator('[data-key=vue] button', { hasText: 'PDF' }).tap(); await page.locator('#settings .btn.primary').tap(); await page.waitForSelector('.page.on canvas'); assert.deepEqual(propres(A), []);
  } finally { await A.close(); }
});

test('le PDF est enregistré : hors ligne, dans une copie et dans un fichier de projet', { skip }, async () => {
  const A = await tablette({ sw: 'allow' }), { page } = A, B = await tablette();
  try {
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 }); await ajouter(page, [CAUTION, `${P}v8.pdf`]); await A.ctx.setOffline(true); await page.reload(); await page.waitForSelector('#pieces li'); await ouvrirPdf(page);
    const fenetre = async () => { await page.locator('#open-set').tap(); await page.locator('#open-project').tap(); }; await fenetre(); await photo(page, 'pdf-projet'); const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#piece-menu button[value=export]').tap()]), f = fs.readFileSync(await dl.path(), 'utf8'), d = unpackProject(f);
    assert.deepEqual(Buffer.from(d.pdf.bytes), fs.readFileSync(`${P}v8.pdf`)); assert.equal(unpackProject(f.replace(/"link":\{"version":1/, '"link":{"version":7')).pdf, null); assert.equal(unpackProject(packProject('x', '<a/>', {})).pdf, null);
    assert.match(await ajouter(B.page, { name: 'a.pupitre', mimeType: 'application/octet-stream', buffer: Buffer.from(f) }), /Projet ouvert/); await ouvrirPdf(B.page); assert.ok(await B.page.locator('.page.on canvas').isVisible());
    // Retirer le PDF : la partition redessinée revient
    await fenetre(); assert.match(await page.locator('#pm-pdf').textContent(), /^Retirer/); await page.locator('#pm-pdf').tap(); await page.waitForSelector('.page.on g.measure', { timeout: 20000 }); assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).pdfIds()).length), 0);
    assert.deepEqual([...propres(A), ...propres(B)].filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to load/.test(x)), []);
  } finally { await A.close(); await B.close(); }
});
