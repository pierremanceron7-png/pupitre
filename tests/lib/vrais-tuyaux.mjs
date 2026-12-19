// Rend une interprétation avec de vrais tuyaux enregistrés dans une église :
// les échantillons d'Oloron-Sainte-Marie déjà présents sur ce PC (micros arrière, dans la nef).
// Ces sons ne sont ni copiés dans le projet ni publiés.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { SR } from './orgue.mjs';
const DIR = process.env.ORGUE_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'Oloron-Sainte-Marie', 'OrganInstallationPackages', '002221');
export const disponible = fs.existsSync(path.join(DIR, 'GO Montre 8', 'A0_R'));
// Mêmes plans sonores que dans GrandOrgue : mains au GO et/ou au Récit, tirasses à la pédale.
export const MELANGES = {
  'récit doux': { mains: [['REC Flute traversiere 8']], pied: [['PED Soubasse 16']] },
  'fonds 8': { mains: [['GO Montre 8'], ['GO Bourdon 8'], ['REC Viole de gambe 8']], pied: [['PED Soubasse 16'], ['GO Bourdon 8']] },
  'grand choeur': { mains: [['GO Montre 8'], ['GO Bourdon 8'], ['GO Octave 4'], ['GO Doublette 2'], ['GO Clairon 4'], ['REC Flute octaviante 4'], ['REC Voix humaine 8']], pied: [['PED Soubasse 16'], ['GO Montre 8'], ['GO Octave 4'], ['GO Clairon 4']] },
};
// Filtre passe-bas avant de passer de 48 à 16 kHz.
const FIR = (() => { const n = 63, h = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { const x = i - 31, w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n); h[i] = w * (x ? Math.sin(2 * Math.PI * 0.145 * x) / (Math.PI * x) : 0.29); s += h[i]; } return h.map((v) => v / s); })();
// Comme GrandOrgue : le relâchement enregistré dépend de la durée d'appui.
const LIBERATION = (sec) => (sec < 0.2 ? 'R1_R' : sec < 0.35 ? 'R2_R' : sec < 0.6 ? 'R3_R' : 'R0_R');
const cache = new Map();
function echantillon(jeu, midi, prise = 'A0_R') {
  const key = `${jeu}/${prise}/${midi}`; if (cache.has(key)) return cache.get(key);
  const d = path.join(DIR, jeu, prise), f = fs.readdirSync(d).find((x) => x.startsWith(String(midi).padStart(3, '0') + '-')); let r = null;
  if (f) {
    const b = fs.readFileSync(path.join(d, f)); let i = 12, data = null, loop = null;
    while (i + 8 <= b.length) { const id = b.toString('latin1', i, i + 4), n = b.readUInt32LE(i + 4); if (id === 'data') data = [i + 8, Math.min(n, b.length - i - 8)]; else if (id === 'smpl' && b.readUInt32LE(i + 36)) loop = [b.readUInt32LE(i + 52), b.readUInt32LE(i + 56)]; i += 8 + n + (n & 1); }
    const N = Math.floor(data[1] / 6), x = new Float32Array(N); for (let k = 0; k < N; k++) x[k] = (b.readIntLE(data[0] + 6 * k, 3) + b.readIntLE(data[0] + 6 * k + 3, 3)) / 16777216;
    const M = Math.floor(N / 3), y = new Float32Array(M); for (let k = 0; k < M; k++) { let s = 0; for (let j = 0; j < 63; j++) { const p = 3 * k + j - 31; if (p >= 0 && p < N) s += FIR[j] * x[p]; } y[k] = s; }
    r = { y, l0: loop ? Math.floor(loop[0] / 3) : 0, l1: loop ? Math.floor(loop[1] / 3) : M - 1 };
  }
  cache.set(key, r); return r;
}
export function vraisTuyaux(jeu, melange) {
  const out = new Float32Array(Math.ceil((jeu.fin + 6) * SR)), bas = Math.max(...jeu.notes.map((n) => n.staff)), plan = typeof melange === 'function' ? melange : () => melange;
  for (const n of jeu.notes) for (const [s] of n.staff === bas && bas >= 2 ? MELANGES[plan(n.on)].pied : MELANGES[plan(n.on)].mains) {
    const e = echantillon(s, n.midi); if (!e) continue;
    const i0 = Math.floor(n.on * SR), len = Math.max(400, Math.floor((n.off - n.on) * SR)), L = e.l1 - e.l0 + 1, X = 640; let env = 0, envR = 0;
    const at = (k) => e.y[k <= e.l1 ? k : e.l0 + ((k - e.l0) % L)];
    for (let k = 0; k < len + X && i0 + k < out.length; k++) out[i0 + k] += at(k) * (k < len ? 1 : 1 - (k - len) / X);
    // Relâchement : la vraie réverbération de l'église, enregistrée à part, ramenée au niveau de la note.
    const dur = n.off - n.on, rel = echantillon(s, n.midi, LIBERATION(dur)); if (!rel) continue;
    for (let k = Math.max(0, len - 1600); k < len; k++) env += at(k) ** 2; env = Math.sqrt(env / Math.min(1600, len));
    for (let k = 0; k < 800; k++) envR += (rel.y[k] ?? 0) ** 2; envR = Math.sqrt(envR / 800);
    const g = Math.min(1.5, env / (envR || 1));
    for (let k = 0; k < rel.y.length && i0 + len + k < out.length; k++) out[i0 + len + k] += rel.y[k] * g * Math.min(1, k / X);
  }
  return out;
}
