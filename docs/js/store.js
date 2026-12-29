// Partitions ajoutées par l'utilisateur (IndexedDB) et réglages (localStorage).
// Tout reste sur la tablette : rien n'est envoyé.

const open = () => new Promise((ok, ko) => {
  const r = indexedDB.open('pupitre', 2);
  // Version 2 : le magasin des projets s'ajoute, les partitions déjà présentes ne bougent pas.
  r.onupgradeneeded = () => { for (const nom of ['scores', 'projets']) if (!r.result.objectStoreNames.contains(nom)) r.result.createObjectStore(nom, { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const run = async (mode, fn, nom = 'scores') => {
  const db = await open();
  try {
    return await new Promise((ok, ko) => {
      const tx = db.transaction(nom, mode), rq = fn(tx.objectStore(nom));
      tx.oncomplete = () => ok(rq?.result); tx.onerror = tx.onabort = () => ko(tx.error);
    });
  } finally { db.close(); }
};
export const allScores = () => run('readonly', (s) => s.getAll());
export const saveScore = (rec) => run('readwrite', (s) => s.put(rec));
export const deleteScore = async (id) => { await run('readwrite', (s) => s.delete(id)); await run('readwrite', (s) => s.delete(id), 'projets'); };

// Un projet = ce que le musicien ajoute à un morceau : { id, items: annotations, bpm, jeux, fermata }.
export const allProjects = () => run('readonly', (s) => s.getAll(), 'projets');
export const loadProject = (id) => run('readonly', (s) => s.get(id), 'projets');
let file = Promise.resolve();
/** Enregistre dans l'ordre des demandes, pour qu'une version ancienne n'écrase jamais une récente. */
export const saveProject = (rec) => { const copie = structuredClone(rec); return (file = file.catch(() => {}).then(() => run('readwrite', (s) => s.put(copie), 'projets'))); };

const KEY = 'pupitre.reglages';
export const DEFAULTS = { size: 'normale', ahead: 1, half: false, fermata: 'normal', paper: 'blanc', side: 'droite', count: 1, sensitivity: 5, mode: 'tempo', jeux: 'auto', tempos: {} };
export function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } }
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* stockage plein ou interdit */ } }
