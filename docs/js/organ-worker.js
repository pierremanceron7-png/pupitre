// Fabrique les sons un par un, à l'écart de l'affichage, dans l'ordre où le morceau en a besoin.
import { pipeSound } from './core/pipes.js';
let file = [], sampleRate = 48000, actif = false;
const suivant = () => {
  const id = file.shift(); if (!id) { actif = false; return; }
  const [reg, div, midi] = id.split('/'), s = pipeSound(reg, div === 'P', +midi, sampleRate);
  postMessage({ id, ...s }, [s.data.buffer]); setTimeout(suivant);
};
self.onmessage = ({ data }) => { file = data.ids; sampleRate = data.sampleRate; if (!actif) { actif = true; suivant(); } };
