import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { parseScore } from '../../docs/js/core/score.js';
export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scores');
export const fichiers = fs.readdirSync(DIR).filter((f) => f.endsWith('.musicxml'));
export const lire = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
export const partition = (motif) => parseScore(lire(fichiers.find((f) => f.includes(motif))));
