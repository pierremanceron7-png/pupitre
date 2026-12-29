// Partitions ajoutées par l'utilisateur (IndexedDB) et réglages (localStorage).
// Tout reste sur la tablette : rien n'est envoyé.

const open = () => new Promise((ok, ko) => {
  const r = indexedDB.open('pupitre', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('scores', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const run = async (mode, fn) => {
  const db = await open();
  try {
    return await new Promise((ok, ko) => {
      const tx = db.transaction('scores', mode), rq = fn(tx.objectStore('scores'));
      tx.oncomplete = () => ok(rq?.result); tx.onerror = tx.onabort = () => ko(tx.error);
    });
  } finally { db.close(); }
};
export const allScores = () => run('readonly', (s) => s.getAll());
export const saveScore = (rec) => run('readwrite', (s) => s.put(rec));
export const deleteScore = (id) => run('readwrite', (s) => s.delete(id));

const KEY = 'pupitre.reglages';
export const DEFAULTS = { size: 'normale', ahead: 1, half: false, fermata: 'normal', paper: 'blanc', side: 'droite', count: 1, sensitivity: 5, mode: 'tempo', jeux: 'auto', tempos: {} };
export function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } }
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* stockage plein ou interdit */ } }
