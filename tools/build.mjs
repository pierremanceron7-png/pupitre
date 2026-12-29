// Prépare docs/ pour la publication : liste des fichiers à garder hors ligne, et numéro de version.
// À relancer après toute modification : npm run build
// Les partitions (dossier scores/) ne sont JAMAIS mises dans docs/ : on les ajoute depuis la tablette.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DOCS = path.join(BASE, 'docs');
const files = [], hash = crypto.createHash('sha256');
(function walk(dir) {
  for (const f of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, f);
    if (/\.(musicxml|mxl|pdf|pupitre)$/i.test(f)) throw new Error(`Partition trouvée dans docs/ : ${f}. Elle serait publiée sur Internet.`);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (!['sw.js', '.nojekyll'].includes(f)) { files.push(path.relative(DOCS, p).split(path.sep).map(encodeURIComponent).join('/')); hash.update(f).update(fs.readFileSync(p)); }
  }
})(DOCS);
const tpl = fs.readFileSync(path.join(BASE, 'tools', 'sw.template.js'), 'utf8'); hash.update(tpl);
const version = hash.digest('hex').slice(0, 12);
fs.writeFileSync(path.join(DOCS, 'sw.js'), tpl.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...files], null, 1)));
fs.writeFileSync(path.join(DOCS, '.nojekyll'), '');
console.log(`docs/ prêt à publier : ${files.length} fichiers, version ${version}, aucune partition.`);
