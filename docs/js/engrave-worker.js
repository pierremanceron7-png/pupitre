// Gravure de la partition avec Verovio, hors du fil principal pour que l'écran reste fluide.
import createVerovioModule from '../vendor/verovio/verovio-module.mjs';
import { VerovioToolkit } from '../vendor/verovio/verovio.mjs';
import { prepareForDisplay } from './core/display.js';

let ready = null;
const toolkit = () => (ready ??= createVerovioModule().then((m) => new VerovioToolkit(m)));
let job = 0;

self.onmessage = async ({ data }) => {
  const id = ++job;
  try {
    const tk = await toolkit();
    if (id !== job) return;
    const { xml, width, height, scale, firstMeasure } = data;
    tk.setOptions({
      pageWidth: Math.round((width * 100) / scale), pageHeight: Math.round((height * 100) / scale), scale,
      pageMarginLeft: 36, pageMarginRight: 36, pageMarginTop: 50, pageMarginBottom: 30,
      breaks: 'auto', header: 'none', footer: 'none', mnumInterval: 1,
      justifyVertically: true, justificationMaxVertical: 0.3, svgViewBox: true, spacingSystem: 6,
    });
    if (!tk.loadData(prepareForDisplay(xml))) throw new Error('Verovio ne peut pas lire cette partition');
    const count = tk.getPageCount();
    const start = Math.max(1, tk.getPageWithElement(`m${firstMeasure}`) || 1);
    postMessage({ type: 'begin', token: data.token, count, start: start - 1 });
    // La page demandée d'abord, puis les suivantes, puis les précédentes.
    const order = [];
    for (let p = start; p <= count; p++) order.push(p);
    for (let p = start - 1; p >= 1; p--) order.push(p);
    for (const p of order) {
      postMessage({ type: 'page', token: data.token, index: p - 1, svg: tk.renderToSVG(p) });
      await new Promise((r) => setTimeout(r));   // laisse passer une nouvelle demande
      if (id !== job) return;
    }
    postMessage({ type: 'done', token: data.token });
  } catch (e) {
    if (id === job) postMessage({ type: 'error', token: data.token, message: String(e?.message ?? e) });
  }
};
