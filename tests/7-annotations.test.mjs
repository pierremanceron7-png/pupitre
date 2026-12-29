// Annotations et projets : elles tiennent à leurs notes, se retrouvent, et ne touchent jamais à la partition.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toAnchor, fromAnchor, strokeItem, strokePoints } from '../docs/js/core/anchor.js';
import { packProject, unpackProject, isProject, cleanItem, fileName } from '../docs/js/core/project.js';
import { tablette, ouvrir } from './lib/tablette.mjs';

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const photo = (page, nom) => process.env.CAPTURES && page.screenshot({ path: `${process.env.CAPTURES}/${nom}.png`, scale: 'css' });
/** Page factice : mesures de largeur l, n par ligne, deux portées. */
function fausse(l, n, total, e = 8) {
  const measures = new Map(), systems = [];
  for (let i = 0; i < total; i++) {
    const sys = Math.floor(i / n), x0 = 20 + (i % n) * l, y = 60 + sys * 300; systems[sys] ??= { y0: y, y1: y + 150 };
    measures.set(i, { x0, x1: x0 + l, sys, points: [0.1, 0.4, 0.7].map((f, k) => [k, x0 + f * l]), staves: [{ y0: y, y1: y + 4 * e }, { y0: y + 110, y1: y + 110 + 4 * e }] });
  }
  return { measures, systems };
}

test('une ancre retrouve son point, et suit sa note dans une autre mise en page', () => {
  const A = fausse(200, 5, 10), B = fausse(330, 2, 10, 11);
  for (const [x, y] of [[50, 50], [120, 90], [333, 200], [700, 380], [5, 400], [1050, 60]]) { const o = fromAnchor(A, toAnchor(A, x, y)); assert.ok(Math.hypot(o.x - x, o.y - y) < 0.05, `${x},${y}`); }
  // Juste sur la deuxième note de la mesure 7 : y reste, même si la mesure a changé de ligne et de largeur.
  const m = A.measures.get(6), a = toAnchor(A, m.points[1][1], m.staves[1].y0 - 16), o = fromAnchor(B, a), n = B.measures.get(6);
  assert.ok(Math.abs(o.x - n.points[1][1]) < 0.5); assert.ok(Math.abs(o.y - (n.staves[1].y0 - 22)) < 0.5);
  assert.equal(fromAnchor(fausse(200, 5, 3), a), null);
});

test('un petit signe garde sa forme, un long trait suit ses mesures', () => {
  const A = fausse(200, 5, 10), B = fausse(330, 2, 10);
  const rond = strokeItem(A, Array.from({ length: 30 }, (_, i) => [215 + 20 * Math.cos(i / 4.6), 80 + 20 * Math.sin(i / 4.6)])); assert.ok(rond.a);
  const L = strokePoints(B, rond).morceaux[0], large = Math.max(...L.map((p) => p[0])) - Math.min(...L.map((p) => p[0])); assert.ok(Math.abs(large - 40) < 1, `${large}`);
  const long = strokeItem(A, [[40, 120], [900, 120]]); assert.ok(long.q); const { morceaux } = strokePoints(B, long);
  assert.equal(morceaux.length, 3);   // cinq mesures sur trois lignes, sans trou au bord des lignes
  assert.ok(morceaux[0].at(-1)[0] > 20 + 660 - 25 && morceaux[1][0][0] < 45);
});

test('fichier de projet : aller-retour exact, contenu étranger refusé ou écarté', () => {
  const xml = '<score-partwise>é "guillemets"\r\n</score-partwise>', items = [{ t: 'texte', c: 'bleu', a: { m: 3, u: 1.5, s: 0, d: -2 }, v: '3' }, { t: 'crayon', c: 'rouge', a: { m: 0, u: 0, s: 1, d: 1 }, p: [0, 0, 1, 1] }, { t: 'surligneur', c: 'jaune', q: [[0, 1, 0, 2], [1, 1, 0, 2]] }];
  const f = packProject('Mon projet', xml, { id: 'x', items, bpm: 72, jeux: 'tutti', fermata: 'long' }), d = unpackProject(f);
  assert.ok(isProject(new TextEncoder().encode(f))); assert.ok(!isProject(new TextEncoder().encode('<?xml version="1.0"?>'))); assert.ok(!isProject(new Uint8Array(0)));
  assert.equal(d.xml, xml); assert.deepEqual(d.projet, { items, bpm: 72, jeux: 'tutti', fermata: 'long' });
  assert.throws(() => unpackProject(f.slice(0, 80)), /abîmé/); assert.throws(() => unpackProject('{"a":1}'), /pas un projet/); assert.throws(() => unpackProject(f.replace('"version":1', '"version":2')), /plus récente/);
  for (const it of [null, {}, { t: 'crayon', a: { m: -1, u: 0, s: 0, d: 0 }, p: [0, 0] }, { t: 'crayon', a: items[0].a, p: [0, null] }, { t: 'texte', a: items[0].a, v: '  ' }, { t: '<img>', q: [] }]) assert.equal(cleanItem(it), null);
  assert.equal(cleanItem({ ...items[0], c: 'url(x)' }).c, 'noir'); assert.equal(fileName('A/B : "C"'), 'A B C.pupitre');
});

/** Trait du doigt, avec de vrais événements tactiles. */
async function doigt(page, pts) {
  const c = (page.__cdp ??= await page.context().newCDPSession(page)), ev = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await ev('touchStart', pts[0]); for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 6; k++) await ev('touchMove', [0, 1].map((j) => pts[i - 1][j] + ((pts[i][j] - pts[i - 1][j]) * k) / 6)); await ev('touchEnd');
}
const nombre = (page, s = '') => page.locator(`.page.on svg.annot > ${s || '*'}`).count();
const tete = (page, m) => page.evaluate((m) => { const b = document.querySelector(`.page #m${m} .notehead`)?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; }, m);
const centre = (page, s) => page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, s);
const projets = (page) => page.evaluate(async () => (await import('/js/store.js')).allProjects());
const stable = async (page) => { await attendre(400); await page.waitForFunction(() => !document.getElementById('play').disabled && document.querySelector('.page.on g.measure')); await attendre(1200); };

test("dans l'application : dessiner, surligner, écrire, gommer, annuler, retrouver", async () => {
  const A = await tablette(), { page } = A;
  try {
    await ouvrir(page, 'personnalisée'); await stable(page); const avant = await page.evaluate(() => document.querySelector('.page.on').innerHTML.length);
    await page.locator('#annotate').tap(); assert.ok(await page.locator('#tools').isVisible()); assert.ok(!(await page.locator('#rail').isVisible()));
    for (const b of await page.locator('#tools button').all()) { const r = await b.boundingBox(); if (r) assert.ok(r.width >= 44 && r.height >= 44 && r.y + r.height <= 800, JSON.stringify(r)); }
    // Crayon et surligneur, au doigt ; un balayage ne tourne pas la page
    await doigt(page, [[620, 520], [900, 500]]); assert.equal(await nombre(page, '.crayon'), 1); await page.locator('[data-tool=surligneur]').tap(); await doigt(page, [[900, 583], [300, 583]]); assert.equal(await nombre(page, '.surligneur'), 1);
    assert.equal(await page.locator('#page-no').textContent(), 'page 1 / 5');
    // Texte : le doigt levé là où s'ouvre la fenêtre ne doit pas choisir un signe par accident
    await page.locator('[data-tool=texte]').tap(); await page.touchscreen.tap(218, 299); await attendre(500); assert.ok(await page.locator('#note-dlg').isVisible(), 'la fenêtre de texte reste ouverte'); await page.locator('#note-dlg button[value=cancel]').tap(); assert.equal(await nombre(page, 'text'), 0);
    const [nx, ny] = await tete(page, 12); await page.touchscreen.tap(nx, ny - 45); await page.locator('#chips button', { hasText: '3' }).tap(); assert.equal(await page.locator('.page.on .annot text').textContent(), '3');
    // Déplacer ce texte, puis le remettre ; le retoucher permet de le changer
    let c = await centre(page, '.annot text'); await doigt(page, [c, [c[0] + 60, c[1]]]); let d = await centre(page, '.annot text'); assert.ok(Math.abs(d[0] - c[0] - 60) < 4, `${d} ${c}`); await page.locator('#undo').tap(); d = await centre(page, '.annot text'); assert.ok(Math.hypot(d[0] - c[0], d[1] - c[1]) < 1);
    await page.touchscreen.tap(...c); await page.locator('#note-text').fill('pouce'); await page.locator('#note-dlg button[value=ok]').tap(); await page.waitForFunction(() => document.querySelector('.annot text')?.textContent === 'pouce', null, { timeout: 3000 }); await photo(page, 'annot-1');
    // Gomme, puis annuler
    await page.locator('[data-tool=gomme]').tap(); await doigt(page, [[760, 480], [760, 540]]); assert.equal(await nombre(page, '.crayon'), 0); assert.equal(await nombre(page), 2); await page.locator('#undo').tap(); assert.equal(await nombre(page), 3);
    await page.locator('#edit-done').tap(); assert.ok(await page.locator('#rail').isVisible());
    // L'écart entre le texte et sa note reste le même dans toutes les mises en page
    const ecart = async () => { const [t, n] = [await centre(page, '.annot text'), await tete(page, 12)]; return [t[0] - n[0], t[1] - n[1]]; }, e0 = await ecart(); assert.ok(Math.abs(e0[0]) < 4);
    await page.setViewportSize({ width: 800, height: 1280 }); await stable(page); const e1 = await ecart(); assert.ok(Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) < 6, `${e0} → ${e1}`); await photo(page, 'annot-2'); await page.setViewportSize({ width: 1280, height: 800 }); await stable(page);
    // Fermée puis rouverte : tout est là, et le morceau joue normalement
    await page.reload(); await page.waitForSelector('#pieces li'); assert.match(await page.locator('#pieces li', { hasText: 'personnalisée' }).textContent(), /3 annotations/); await ouvrir(page, 'personnalisée'); await stable(page); assert.equal(await nombre(page), 3); assert.equal(await page.locator('.annot text').textContent(), 'pouce');
    await page.locator('#play').tap(); await page.waitForFunction(() => +document.getElementById('m-now').textContent >= 2, null, { timeout: 15000 }); assert.equal(await nombre(page), 3); await page.locator('#play').tap();
    // Le bouton Retour de la tablette quitte d'abord le dessin, puis le morceau
    await page.locator('#annotate').tap(); await page.goBack(); await attendre(300); assert.ok(await page.locator('#rail').isVisible()); await page.goBack(); await attendre(300); assert.ok(await page.locator('#library').isVisible());
    assert.ok(avant > 0); assert.deepEqual(A.errors.filter((x) => !/Service Worker/.test(x)), []);
  } finally { await A.close(); }
});

test("dans l'application : copie, fichier de projet, autre tablette ; la partition reste identique", async () => {
  const A = await tablette(), { page } = A, B = await tablette(); const source = fs.readdirSync('scores').find((f) => /personnalis/.test(f)), xml = fs.readFileSync(`scores/${source}`, 'utf8');
  try {
    await page.locator('#file').setInputFiles(`scores/${source}`); await page.waitForFunction(() => !/Lecture de/.test(document.getElementById('lib-note').textContent)); await ouvrir(page, 'personnalisée'); await stable(page);
    await page.locator('#annotate').tap(); await doigt(page, [[620, 520], [900, 500]]); await page.locator('#edit-done').tap(); await page.locator('#faster').tap(); const bpm = await page.locator('#bpm').textContent();
    const fenetre = async () => { await page.locator('#open-set').tap(); await page.locator('#open-project').tap(); assert.ok(await page.locator('#piece-menu').isVisible()); };
    await fenetre(); await page.locator('#pm-name').fill('Messe de Noël'); await page.locator('#piece-menu button[value=copy]').tap(); await page.waitForFunction(() => /Copie enregistrée : Messe de Noël/.test(document.getElementById('banner').textContent));
    await fenetre(); await photo(page, 'projet'); const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#piece-menu button[value=export]').tap()]); assert.match(dl.suggestedFilename(), /\.pupitre$/); const fichier = await dl.path(), d = unpackProject(fs.readFileSync(fichier, 'utf8')); assert.equal(d.projet.items.length, 1); assert.equal(d.projet.bpm, +bpm);
    const texte = (s) => s.replace(/^\uFEFF/, ''); assert.equal(texte(d.xml), texte(xml), 'partition identique au caractère près');
    // Modifier la copie ne change pas l'original
    await page.locator('#back-lib').tap(); await ouvrir(page, 'Messe de Noël'); await stable(page); assert.equal(await nombre(page), 1); await page.locator('#annotate').tap(); await doigt(page, [[100, 300], [160, 300]]); assert.equal(await nombre(page), 2); await page.locator('#edit-done').tap(); await attendre(200);
    assert.deepEqual((await projets(page)).map((p) => p.items.length).sort(), [1, 2]);
    // Sur une autre tablette : même partition, même dessin, même tempo ; ouvert deux fois, rien n'est écrasé
    const autre = { name: dl.suggestedFilename(), mimeType: 'application/octet-stream', buffer: fs.readFileSync(fichier) }; for (let i = 0; i < 2; i++) { await B.page.locator('#file').setInputFiles(autre); await B.page.waitForFunction(() => /Projet ouvert/.test(document.getElementById('lib-note').textContent)); }
    assert.equal((await projets(B.page)).length, 2); await B.page.locator('#pieces .open', { hasText: '1 annotation' }).first().tap(); await B.page.waitForFunction(() => !document.getElementById('stand').hidden && !document.getElementById('play').disabled); await stable(B.page); assert.equal(await nombre(B.page), 1); assert.equal(await B.page.locator('#bpm').textContent(), bpm);
    // Fichier abîmé : refusé clairement, rien n'est ajouté
    await B.page.locator('#back-lib').tap(); await B.page.locator('#file').setInputFiles({ ...autre, buffer: autre.buffer.subarray(0, 500) }); await B.page.waitForFunction(() => /abîmé/.test(document.getElementById('lib-note').textContent)); assert.equal((await projets(B.page)).length, 2);
    for (const X of [A, B]) assert.deepEqual(X.errors.filter((x) => !/Service Worker/.test(x)), []);
  } finally { await A.close(); await B.close(); }
});

test('mise à jour : les partitions déjà ajoutées avec l’ancienne version sont conservées', async () => {
  const A = await tablette(), { page } = A, xml = fs.readFileSync(`scores/${fs.readdirSync('scores').find((f) => /Nessun/i.test(f))}`, 'utf8');
  try {
    await page.goto(`${A.url}manifest.webmanifest`);
    await page.evaluate(async (xml) => { await new Promise((r) => { const d = indexedDB.deleteDatabase('pupitre'); d.onsuccess = d.onerror = r; }); await new Promise((ok, ko) => { const r = indexedDB.open('pupitre', 1); r.onupgradeneeded = () => r.result.createObjectStore('scores', { keyPath: 'id' }); r.onerror = ko; r.onsuccess = () => { const t = r.result.transaction('scores', 'readwrite'); t.objectStore('scores').put({ id: 'ancien', title: 'Ancienne partition', file: 'x.musicxml', measures: 10, seconds: 60, xml }); t.oncomplete = () => { r.result.close(); ok(); }; }; }); }, xml);
    await page.goto(A.url); await ouvrir(page, 'Ancienne partition'); await stable(page); await page.locator('#annotate').tap(); await doigt(page, [[300, 300], [360, 300]]); assert.equal(await nombre(page), 1); await attendre(200);
    // Supprimer efface aussi les annotations, après deux touches
    await page.locator('#edit-done').tap(); await page.locator('#back-lib').tap(); await page.waitForSelector('text=1 annotation'); await page.locator('#pieces li', { hasText: 'Ancienne' }).locator('button').last().tap(); await page.locator('#pm-delete').tap(); assert.match(await page.locator('#pm-delete').textContent(), /annotations effacées/); await page.locator('#pm-delete').tap(); await attendre(500); assert.equal(await page.locator('#pieces li', { hasText: 'Ancienne' }).count(), 0); assert.equal((await projets(page)).length, 0);
  } finally { await A.close(); }
});
