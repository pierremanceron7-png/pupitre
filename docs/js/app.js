import { parseScore, measureAt, beatLength } from './core/score.js';
import { buildTimeline, FERMATA } from './core/timeline.js';
import { Transport } from './core/transport.js';
import { readScoreFile, niceTitle } from './core/files.js';
import { Pages, SIZES } from './pages.js';
import { Listener } from './listen.js';
import { Player } from './player.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const set = store.loadSettings();
const save = () => store.saveSettings(set);

/* ---------- Bibliothèque ---------- */

let library = [];
const mmss = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`;

function describe(id, xml, fileName, extra = {}) {
  const score = parseScore(xml);
  if (!score.notes.length) throw new Error('aucune note dans ce fichier');
  return { id, title: niceTitle(score.title, fileName), composer: score.composer, measures: score.measures.length, seconds: buildTimeline(score).duration, repeats: score.repeats, ...extra };
}

async function loadLibrary() {
  const mine = await store.allScores().catch(() => []);
  let bundled = [];
  try {
    const r = await fetch('scores/index.json');
    if (r.ok) bundled = (await r.json()).map((p) => ({ ...p, url: `scores/${encodeURIComponent(p.file)}` }));
  } catch { /* version publiée sans partitions, ou hors ligne */ }
  const names = new Set(mine.map((p) => p.file));
  library = [...mine, ...bundled.filter((p) => !names.has(p.file))].sort((a, b) => a.title.localeCompare(b.title, 'fr', { numeric: true }));
  drawLibrary();
}

function drawLibrary(message = '') {
  $('lib-note').textContent = message || (library.length ? '' : 'Aucune partition pour le moment. Touchez « Ajouter des partitions » et choisissez vos fichiers .musicxml ou .mxl : ils restent sur la tablette et marchent ensuite sans Internet.');
  $('pieces').replaceChildren(...library.map((p) => {
    const li = document.createElement('li');
    const open = document.createElement('button'); open.className = 'open';
    const b = document.createElement('b'); b.textContent = p.title;
    const s = document.createElement('span'); s.textContent = [p.composer, `${p.measures} mesures`, mmss(p.seconds)].filter(Boolean).join(' · ');
    open.append(b, s); open.onclick = () => openPiece(p); li.append(open);
    if (p.xml) {
      const m = document.createElement('button'); m.className = 'more'; m.textContent = '⋯'; m.setAttribute('aria-label', `Modifier ${p.title}`);
      m.onclick = () => pieceMenu(p); li.append(m);
    }
    return li;
  }));
}

// Sur Android, showOpenFilePicker ouvre directement l'explorateur de fichiers. À défaut, on passe par le champ fichier.
let directPicker = typeof window.showOpenFilePicker === 'function';
$('add').onclick = async () => {
  if (!directPicker) { $('file').click(); return; }
  let handles;
  try { handles = await window.showOpenFilePicker({ multiple: true }); }
  catch (err) {
    if (err.name === 'AbortError') return;   // choix annulé
    directPicker = false; drawLibrary('L\'explorateur de fichiers ne s\'est pas ouvert. Touchez encore une fois « Ajouter des partitions ».');
    return;
  }
  addFiles(await Promise.all(handles.map((h) => h.getFile())));
};
$('file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; addFiles(files); };

async function addFiles(files) {
  const bad = []; let ok = 0;
  for (const f of files) {
    $('lib-note').textContent = `Lecture de ${f.name}…`;
    try {
      const xml = await readScoreFile(await f.arrayBuffer());
      const old = library.find((p) => p.file === f.name && p.xml);
      await store.saveScore(describe(old?.id ?? crypto.randomUUID(), xml, f.name, { file: f.name, xml }));
      ok++;
    } catch (err) { bad.push(`${f.name} : ${err.message}`); }
  }
  if (ok) navigator.storage?.persist?.();
  await loadLibrary();
  if (bad.length) drawLibrary(`${bad.length} fichier(s) non ajouté(s). ${bad.join(' — ')}`);
}

function pieceMenu(p) {
  const d = $('piece-menu');
  $('pm-title').textContent = p.title; $('pm-name').value = p.title;
  d.returnValue = '';
  d.onclose = async () => {
    if (d.returnValue === 'delete') await store.deleteScore(p.id);
    else if (d.returnValue === 'save' && $('pm-name').value.trim()) await store.saveScore({ ...p, title: $('pm-name').value.trim() });
    else return;
    loadLibrary();
  };
  d.showModal();
}

/* ---------- Pupitre ---------- */

let piece = null, score = null, transport = null, listener = null, player = null, startMi = 0, browseUntil = 0, bannerTimer = 0;
const pages = new Pages($('pages'), {
  onMeasure: pickMeasure,
  onSwipe: (dir) => { pages.show(pages.shown + dir); browseUntil = performance.now() + 6000; },
  onState: (s, msg) => {
    if (s === 'loading') banner('Gravure de la partition…');
    else if (s === 'ready') { banner(''); $('play').disabled = false; pages.setStart(startMi); refresh(); }
    else if (s === 'error') banner(`Partition illisible : ${msg}`);
  },
});

const running = () => set.mode === 'tempo' ? ['run', 'count'].includes(transport?.state) : set.mode === 'lecture' ? !!(player?.active || player?.loading) : !!listener?.active;

function banner(text, ms = 0) {
  clearTimeout(bannerTimer);
  $('banner').textContent = text; $('banner').hidden = !text;
  if (text && ms) bannerTimer = setTimeout(() => { $('banner').hidden = true; }, ms);
}

async function openPiece(p) {
  try {
    const xml = p.xml ?? await (await fetch(p.url)).text();
    piece = p; piece.source = xml; score = parseScore(xml);
  } catch (e) { drawLibrary(`Impossible d'ouvrir ${p.title} : ${e.message}`); return; }
  transport = new Transport(score, buildTimeline(score, { fermata: FERMATA[set.fermata] }));
  transport.countMeasures = set.count;
  if (set.tempos[p.id]) transport.setBpm(set.tempos[p.id]);
  listener = new Listener(score, { onUpdate: onHeard, onError: (m) => { stop(); banner(m, 12000); } });
  player = new Player(score, { onEnd: () => { transport.goto(score.lengthQ); transport.state = 'end'; startMi = 0; refresh(); }, onError: (m) => { stop(); banner(m, 12000); } });
  if (set.mode === 'lecture') set.mode = 'tempo';   // jamais de son par surprise à l'ouverture d'un morceau
  startMi = 0; parties = {};
  $('library').hidden = true; $('stand').hidden = false; $('play').disabled = true;
  document.title = `${p.title} – Pupitre`;
  history.pushState({ stand: true }, '');
  keepAwake(true); refresh();
  engrave();
  if (score.repeats) setTimeout(() => banner('Cette partition contient des reprises : elles ne sont pas rejouées automatiquement.', 8000), 1500);
}

function closePiece() {
  stop(); keepAwake(false);
  listener?.dispose(); listener = null; player?.dispose(); player = null; transport = null; piece = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $('stand').hidden = true; $('library').hidden = false; document.title = 'Pupitre';
  drawLibrary();
}

function engrave() { pages.half = set.half; pages.load(piece.source, score, { size: set.size, firstMeasure: running() || transport.state === 'pause' ? transport.measure : startMi }); }

const span = (mi) => { const m = score.measures[mi]; return [m.startQ, m.startQ + m.lenQ]; };
function pickMeasure(mi) {
  browseUntil = 0;
  if (running()) {
    transport.gotoMeasure(mi);
    if (set.mode === 'ecoute') { listener.relocate(...span(mi)); banner(`Recalé à la mesure ${score.measures[mi].number}`, 1500); }
    else if (set.mode === 'lecture') hearFrom();
    else if (transport.state === 'count') transport.start();
  } else { startMi = mi; if (transport.state === 'pause' || transport.state === 'end') transport.state = 'stop'; transport.gotoMeasure(mi); pages.setStart(mi); pages.hideCursor(); }
  refresh();
}

async function play() {
  if (!transport || $('play').disabled) return;
  if (running()) { pause(); return; }
  browseUntil = 0; banner('');
  if (transport.state === 'end') transport.gotoMeasure(startMi);
  if (set.mode === 'tempo') transport.start();
  else if (set.mode === 'lecture') hearFrom();
  else {
    transport.gotoMeasure(transport.measure);
    banner('Ouverture du micro…');
    const ok = await listener.start(transport.q, { sensitivity: set.sensitivity, speed: transport.ratio });
    if (!ok) return;
    transport.state = 'stop';
    banner(`À l'écoute : jouez à partir de la mesure ${score.measures[transport.measure].number}`);
  }
  keepAwake(true); last = performance.now(); refresh();
}
function pause() {
  if (set.mode === 'tempo') transport.pause();
  else if (set.mode === 'lecture') { player.stop(); transport.state = 'pause'; }
  else { listener.stop(); transport.state = 'pause'; }
  startMi = transport.measure; pages.setStart(startMi); banner(''); refresh();
}
function stop() { if (transport) { listener?.stop(); player?.stop(); if (transport.state !== 'end') transport.state = 'stop'; } refresh(); }

function backOne() {
  if (!transport) return;
  browseUntil = 0;
  if (set.mode !== 'tempo' && running()) {
    const m = score.measures[transport.measure];
    transport.gotoMeasure(transport.q - m.startQ > beatLength(m) ? transport.measure : transport.measure - 1);
    if (set.mode === 'lecture') hearFrom(); else listener.relocate(...span(transport.measure));
  } else transport.back();
  if (!running()) { startMi = transport.measure; pages.setStart(startMi); pages.show(pages.pageOfMeasure(startMi)); pages.hideCursor(); }
  refresh();
}

function changeBpm(d) {
  transport.setBpm(transport.bpm + d); set.tempos[piece.id] = transport.bpm; player?.setRatio(transport.ratio); save(); refresh();
}

function setMode(mode) {
  if (mode === set.mode) return;
  if (running()) pause();
  set.mode = mode; save();
  if (transport) transport.state = 'stop';
  refresh();
}

/* ---------- Mode lecture ---------- */

let parties = {};     // { md, mg, ped } : false = partie muette. Tout rejoue à l'ouverture d'un morceau.
function togglePart(p) {
  parties[p] = parties[p] === false; player?.setParts(parties);
  if (['md', 'mg', 'ped'].every((x) => parties[x] === false || $(`part-${x}`).hidden)) banner('Aucune partie allumée : touchez MG, MD ou Pédale.', 3000); else if (player?.active) banner('');
  refresh();
}
/** Fait entendre le morceau depuis le début de la mesure en cours. */
async function hearFrom() {
  transport.gotoMeasure(transport.measure); transport.state = 'stop';
  if (player.active) { player.seek(transport.t); return; }
  player.setPlaylist(transport.tl, set.jeux, parties);
  const attente = setTimeout(() => player?.loading && banner('Préparation des sons…'), 250), ok = player.start(transport.t, transport.ratio);
  refresh();
  if (await ok) { banner(''); refresh(); }
  clearTimeout(attente);
}
/** Position entendue. Pendant la préparation des sons, on attend sur place. */
const heardQ = (now) => (player.active ? transport.tl.toQ(player.displayT(now)) : transport.q);

/* ---------- Mode écoute ---------- */

function onHeard(u) {
  heard = u;
  const m = $('meter');
  $('lvl').style.transform = `scaleY(${u.level})`; $('gate').style.bottom = `${u.gate * 100}%`;
  m.classList.toggle('under', !u.sound); m.classList.toggle('clip', u.clip);
  m.setAttribute('aria-valuenow', Math.round(u.level * 100));
  if (u.state !== lastState) {
    lastState = u.state;
    if (u.state === 'suit') banner('');
    else if (u.state === 'perdu') banner('Je cherche où vous en êtes… Touchez une mesure pour me recaler.');
    else if (u.state === 'fin') { listener.stop(); transport.goto(score.lengthQ); transport.state = 'end'; banner(''); refresh(); }
  }
}
let heard = null, lastState = '';

/* ---------- Affichage ---------- */

let last = performance.now(), lastCount = null;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (!transport || $('stand').hidden) return;
  const before = transport.state;
  if (set.mode === 'tempo') transport.tick(dt);
  else if (set.mode === 'lecture') { if (player.active) transport.goto(heardQ(now)); }
  else if (listener?.active) transport.goto(listener.displayQ(now));
  if (transport.state !== before && transport.state === 'end') { startMi = 0; refresh(); }
  if (pages.count && now > browseUntil && (running() || transport.state === 'end')) {
    const mi = measureAt(score, Math.min(transport.q, score.lengthQ - 1e-3));
    pages.follow(transport.q, mi, set.ahead * beatLength(score.measures[mi]));
    pages.cursor.classList.toggle('unsure', set.mode === 'ecoute' && heard?.state !== 'suit');
  } else if (now <= browseUntil) pages.hideCursor();
  const c = transport.countNumber;
  if (c !== null || lastCount !== null) {
    const key = c === null ? null : `${transport.countLeft}`;
    if (key !== lastCount) {
      lastCount = key; $('count').hidden = c === null;
      if (c !== null) {
        const b = $('count').firstElementChild; b.textContent = c;
        b.classList.remove('beat'); void b.offsetWidth; b.classList.add('beat');
        $('count').lastElementChild.textContent = `Départ mesure ${score.measures[transport.measure].number}`;
      }
    }
  }
  const num = score.measures[measureAt(score, Math.min(transport.q, score.lengthQ - 1e-3))].number;
  if ($('m-now').textContent !== num) $('m-now').textContent = num;
}
requestAnimationFrame(frame);

function refresh() {
  const on = running(), eco = set.mode === 'ecoute', lec = set.mode === 'lecture';
  $('stand').classList.toggle('running', on);
  $('stand').classList.toggle('left', set.side === 'gauche');
  document.body.classList.toggle('creme', set.paper === 'crème'); document.body.classList.toggle('nuit', set.paper === 'nuit');
  $('mode-tempo').setAttribute('aria-pressed', !eco && !lec); $('mode-lecture').setAttribute('aria-pressed', lec); $('mode-ecoute').setAttribute('aria-pressed', eco);
  $('parts').hidden = !lec || !score || score.staves < 2; $('part-ped').hidden = !score || score.staves < 3;
  for (const p of ['md', 'mg', 'ped']) { const muet = parties[p] === false; $(`part-${p}`).setAttribute('aria-pressed', !muet); $('pages').classList.toggle(`sans-${p}`, lec && muet); }
  $('tempo-box').hidden = eco; $('mic-box').hidden = !eco;
  if (!on) { $('lvl').style.transform = 'scaleY(0)'; lastState = ''; heard = null; }
  $('sens').textContent = set.sensitivity;
  if (transport) $('bpm').textContent = transport.bpm;
  const label = on ? 'Pause' : transport?.state === 'pause' ? 'Reprendre' : eco ? 'Écouter' : lec ? 'Entendre' : 'Jouer';
  $('play-txt').textContent = label; $('play').setAttribute('aria-label', label);
}

/* ---------- Boutons ---------- */

/** Appui long = répétition. */
function repeat(btn, fn) {
  let t = 0;
  const end = () => { clearTimeout(t); clearInterval(t); t = 0; };
  btn.addEventListener('pointerdown', (e) => { if (e.button) return; fn(); t = setTimeout(() => { t = setInterval(fn, 110); }, 450); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, end);
  btn.addEventListener('click', (e) => { if (e.detail === 0) fn(); });   // clavier
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
repeat($('faster'), () => changeBpm(1)); repeat($('slower'), () => changeBpm(-1));
const sens = (d) => { set.sensitivity = Math.min(10, Math.max(1, set.sensitivity + d)); save(); listener?.setSensitivity(set.sensitivity); refresh(); };
repeat($('sens-up'), () => sens(1)); repeat($('sens-down'), () => sens(-1));
for (const p of ['md', 'mg', 'ped']) $(`part-${p}`).onclick = () => togglePart(p);
$('play').onclick = play; $('prev-m').onclick = backOne;
$('mode-tempo').onclick = () => setMode('tempo'); $('mode-ecoute').onclick = () => setMode('ecoute'); $('mode-lecture').onclick = () => setMode('lecture');
$('back-lib').onclick = () => history.back();
$('open-set').onclick = () => $('settings').showModal();
addEventListener('popstate', () => { if (!$('stand').hidden) closePiece(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

// Pédale tourne-pages Bluetooth ou clavier, si vous en avez un.
addEventListener('keydown', (e) => {
  if ($('stand').hidden || document.querySelector('dialog[open]') || e.repeat) return;
  const dir = { PageDown: 1, ArrowRight: 1, ArrowDown: 1, PageUp: -1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (dir) { e.preventDefault(); pages.show(pages.shown + dir); browseUntil = performance.now() + 6000; }
  else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); play(); }
});

/* ---------- Réglages ---------- */

const CHOICES = {
  size: Object.keys(SIZES).map((s) => [s[0].toUpperCase() + s.slice(1), s]),
  turn: [['Page entière', false], ['Demi-page', true]],
  ahead: [0, 1, 2, 3, 4].map((n) => [String(n), n]),
  fermata: [['Court', 'court'], ['Normal', 'normal'], ['Long', 'long']],
  count: [['Aucun', 0], ['1 mesure', 1], ['2 mesures', 2]],
  paper: [['Blanc', 'blanc'], ['Crème', 'crème'], ['Nuit', 'nuit']],
  jeux: [['Automatique', 'auto'], ['Doux', 'doux'], ['Fonds', 'fonds'], ['Tutti', 'tutti']],
  side: [['À gauche', 'gauche'], ['À droite', 'droite']],
};
for (const fs of document.querySelectorAll('fieldset[data-key]')) {
  const key = fs.dataset.key === 'turn' ? 'half' : fs.dataset.key, box = document.createElement('div');
  box.className = 'choice';
  const draw = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', CHOICES[fs.dataset.key][i][1] === set[key]));
  box.append(...CHOICES[fs.dataset.key].map(([label, value]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.onclick = () => { set[key] = value; save(); draw(); applySetting(key); };
    return b;
  }));
  draw(); fs.append(box);
}
function applySetting(key) {
  refresh();
  if (!transport) return;
  if (key === 'size' || key === 'half') engrave();
  else if (key === 'fermata') { transport.setTimeline(buildTimeline(score, { fermata: FERMATA[set.fermata] })); if (player.active) player.setPlaylist(transport.tl, set.jeux, parties); }
  else if (key === 'jeux') { if (player.active) player.setPlaylist(transport.tl, set.jeux, parties); }
  else if (key === 'count') transport.countMeasures = set.count;
}

/* ---------- Écran allumé, plein écran, taille ---------- */

let lock = null, wantLock = false;
async function keepAwake(on) {
  wantLock = on;
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  if ((lock && !lock.released) || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; /* batterie faible : Android refuse */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && set.mode === 'lecture' && running()) pause(); if (document.visibilityState === 'visible') { last = performance.now(); if (wantLock) keepAwake(true); } });

let resizeTimer = 0, size = '';
new ResizeObserver(() => {
  const s = `${$('pages').clientWidth}x${$('pages').clientHeight}`;
  if (s === size || s === '0x0') return;
  const firstTime = !size; size = s;
  clearTimeout(resizeTimer);
  if (piece && !firstTime) resizeTimer = setTimeout(() => piece && (pages.w !== $('pages').clientWidth || pages.h !== $('pages').clientHeight) && engrave(), 250);
}).observe($('pages'));

/* ---------- Installation et hors ligne ---------- */

let prompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; $('install').hidden = false; });
$('install').onclick = async () => { const p = prompt; prompt = null; $('install').hidden = true; await p?.prompt(); };
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => navigator.serviceWorker.ready.then(() => { $('version').textContent = 'Prêt à fonctionner sans Internet. Gravure : Verovio (LGPL-3.0).'; return reg; })).catch(() => {});
}

refresh();
loadLibrary();
