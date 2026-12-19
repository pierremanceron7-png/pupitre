// Le suivi tourne ici, à l'écart de l'affichage. Le son n'est ni enregistré ni envoyé.
import { Tracker } from './core/tracker.js';
let tracker = null, on = false;
const feed = ({ data }) => { if (on) tracker.push(data, ({ follower, ...u }) => postMessage({ type: 'update', u })); };
self.onmessage = ({ data }) => {
  if (data.type === 'score') tracker = new Tracker(data.score);
  else if (data.type === 'start') { tracker.start(data.q, data); on = true; data.port.onmessage = feed; }
  else if (data.type === 'stop') on = false;
  else if (data.type === 'relocate') { if (on) tracker.relocate(data.q, data.endQ); }
  else if (data.type === 'gate') tracker.gate = data.gate;
};
