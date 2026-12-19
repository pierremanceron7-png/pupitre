// Petit serveur pour essayer l'application sur ce PC : npm start, puis http://localhost:8123
// Ici seulement, les partitions du dossier scores/ apparaissent d'office dans la bibliothèque.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { parseScore } from '../docs/js/core/score.js'; import { buildTimeline } from '../docs/js/core/timeline.js'; import { niceTitle } from '../docs/js/core/files.js';
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DOCS = path.join(BASE, 'docs'), SCORES = path.join(BASE, 'scores');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', musicxml: 'application/xml' };
let index = null;
const listScores = () => index ??= JSON.stringify(!fs.existsSync(SCORES) ? [] : fs.readdirSync(SCORES).filter((f) => /\.(musicxml|xml)$/i.test(f)).map((file) => {
  const s = parseScore(fs.readFileSync(path.join(SCORES, file), 'utf8'));
  return { id: file, file, title: niceTitle(s.title, file), composer: s.composer, measures: s.measures.length, seconds: Math.round(buildTimeline(s).duration), repeats: s.repeats };
}));
export function serve(port = 8123) {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (url === '/scores/index.json') { res.writeHead(200, { 'content-type': TYPES.json }).end(listScores()); return; }
      const root = url.startsWith('/scores/') ? BASE : DOCS, p = path.join(root, url), f = p.endsWith(path.sep) ? p + 'index.html' : p;
      if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(res);
    }).listen(port, '127.0.0.1', () => ok(s));
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const port = +(process.env.PORT || 8123); await serve(port); console.log(`Pupitre : http://localhost:${port}`); }
