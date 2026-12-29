// Annotations sur la partition : crayon, surligneur, texte, gomme. Une couche de dessin par page.
import { toAnchor, fromAnchor, strokeItem, strokePoints } from './core/anchor.js';

export const ENCRES = {
  crayon: { noir: '#16130f', rouge: '#c8321f', bleu: '#1d4fb8', vert: '#17783a' },
  surligneur: { jaune: '#ffd21f', vert: '#7fdc55', rose: '#ff86ad', bleu: '#74c2ff' },
};
ENCRES.texte = ENCRES.crayon;
const EPAIS = { crayon: 0.26, surligneur: 1.9 }, SVG = 'http://www.w3.org/2000/svg', TEXTE = 2.7;
const el = (tag, at) => { const n = document.createElementNS(SVG, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
const f1 = (v) => v.toFixed(1);
/** Courbe douce passant près des points : gomme les tremblements du doigt. */
const trace = (L) => { if (L.length < 3) { const [a, b = a] = L; return `M${f1(a[0])} ${f1(a[1])}L${f1(b[0] + 0.01)} ${f1(b[1])}`; } let d = `M${f1(L[0][0])} ${f1(L[0][1])}`; for (let i = 1; i < L.length - 1; i++) d += `Q${f1(L[i][0])} ${f1(L[i][1])} ${f1((L[i][0] + L[i + 1][0]) / 2)} ${f1((L[i][1] + L[i + 1][1]) / 2)}`; const z = L[L.length - 1]; return `${d}L${f1(z[0])} ${f1(z[1])}`; };
const versSegment = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };

export class Annotator {
  constructor(pages, { onChange, onText }) {
    this.pages = pages; this.onChange = onChange; this.onText = onText;
    this.items = []; this.past = []; this.on = false; this.tool = 'crayon'; this.ink = { crayon: 'rouge', surligneur: 'jaune', texte: 'rouge' }; this.last = null;
    pages.onMount = (i) => this.draw(i);
    const root = pages.root, at = (e) => { const b = root.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    root.addEventListener('pointerdown', (e) => { if (!this.on || !e.isPrimary || e.button) return; root.setPointerCapture(e.pointerId); this.#down(...at(e)); });
    root.addEventListener('pointermove', (e) => { if (this.geste && e.isPrimary) for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) this.#move(...at(c)); });
    root.addEventListener('pointerup', (e) => { if (this.geste && e.isPrimary) this.#up(...at(e)); });
    root.addEventListener('pointercancel', () => this.#cancel());
    // Le navigateur ne doit rien tirer du geste (élan de défilement, clic) : sinon la touche suivante, juste après un trait ou un balayage, est perdue.
    root.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }
  load(items) { this.items = items; this.past = []; this.last = null; this.drawAll(); }
  setOn(on) { this.#cancel(); this.on = this.pages.locked = on; this.last = null; if (on) { this.past = []; this.pages.show(this.pages.shown); } }
  get canUndo() { return this.past.length > 0; }
  undo() { if (!this.past.length) return; this.items = this.past.pop(); this.last = null; this.drawAll(); this.onChange(this.items); }
  #commit(items) { this.past.push(this.items); if (this.past.length > 200) this.past.shift(); this.items = items; this.drawAll(); this.onChange(items); }

  drawAll() { for (const i of this.pages.els.keys()) this.draw(i); }
  draw(i) {
    const page = this.pages.els.get(i), geo = this.pages.geo[i]; if (!page || !geo) return;
    page.querySelector(':scope > svg.annot')?.remove(); const svg = el('svg', { class: 'annot' });
    for (const it of this.items) { const n = this.#node(geo, it); if (n) { n.item = it; svg.append(n); } }
    page.append(svg); return svg;
  }
  #node(geo, it) {
    if (it.t === 'texte') { const o = fromAnchor(geo, it.a); if (!o) return null; const n = el('text', { x: f1(o.x), y: f1(o.y), 'font-size': f1(TEXTE * o.e), fill: ENCRES.texte[it.c] }); n.textContent = it.v; return n; }
    const { e, morceaux } = strokePoints(geo, it); if (!morceaux.length) return null;
    return el('path', { d: morceaux.map(trace).join(''), stroke: ENCRES[it.t][it.c], 'stroke-width': f1(EPAIS[it.t] * e), class: it.t });
  }
  get #geo() { return this.pages.geo[this.pages.shown]; }
  get #layer() { return this.pages.els.get(this.pages.shown)?.querySelector(':scope > svg.annot'); }

  /** Annotation touchée, la plus récente d'abord. */
  hit(x, y, { texte = false, marge = 14 } = {}) {
    for (const n of [...(this.#layer?.children ?? [])].reverse()) {
      const it = n.item; if (!it || (texte && it.t !== 'texte')) continue;
      if (it.t === 'texte') { const b = n.getBBox(); if (x > b.x - marge && x < b.x + b.width + marge && y > b.y - marge && y < b.y + b.height + marge) return it; continue; }
      const { e, morceaux } = strokePoints(this.#geo, it), r = marge + (EPAIS[it.t] * e) / 2;
      if (morceaux.some((L) => (L.length < 2 ? Math.hypot(L[0][0] - x, L[0][1] - y) < r : L.some((p, k) => k && versSegment(x, y, L[k - 1], p) < r)))) return it;
    }
    return null;
  }
  #down(x, y) {
    if (!this.#geo) return; const t = this.tool; this.geste = { t, x, y, pts: [[x, y]], avant: this.items, page: this.pages.shown };
    if (t === 'gomme') this.#erase(x, y);
    else if (t === 'texte') this.geste.item = this.hit(x, y, { texte: true });
    else { const e = this.#unit(); this.geste.n = el('path', { d: trace(this.geste.pts), stroke: ENCRES[t][this.ink[t]], 'stroke-width': f1(EPAIS[t] * e), class: t }); this.#layer?.append(this.geste.n); }
  }
  #unit() { const m = this.#geo.measures.values().next().value; return (m.staves[0].y1 - m.staves[0].y0) / 4; }
  #move(x, y) {
    const g = this.geste, z = g.pts[g.pts.length - 1];
    if (g.t === 'gomme') { const n = Math.ceil(Math.hypot(x - z[0], y - z[1]) / 10); for (let k = 1; k <= n; k++) this.#erase(z[0] + ((x - z[0]) * k) / n, z[1] + ((y - z[1]) * k) / n); g.pts = [[x, y]]; return; }
    if (Math.hypot(x - z[0], y - z[1]) < 2) return; g.pts.push([x, y]);
    if (g.t !== 'texte') { g.n.setAttribute('d', trace(g.pts)); return; }
    if (g.item && (g.bouge ||= Math.hypot(x - g.x, y - g.y) > 8)) for (const n of this.#layer.children) if (n.item === g.item) n.setAttribute('transform', `translate(${f1(x - g.x)} ${f1(y - g.y)})`);
  }
  #erase(x, y) { const it = this.hit(x, y); if (it) { this.items = this.items.filter((k) => k !== it); this.draw(this.pages.shown); } }
  #up(x, y) {
    const g = this.geste; this.geste = null; const geo = this.pages.geo[g.page];
    if (g.t === 'gomme') { if (this.items !== g.avant) { this.past.push(g.avant); this.last = null; this.drawAll(); this.onChange(this.items); } return; }
    if (g.t === 'texte') {
      if (g.item && g.bouge) { const o = fromAnchor(geo, g.item.a), neuf = { ...g.item, a: toAnchor(geo, o.x + x - g.x, o.y + y - g.y) }; this.#commit(this.items.map((k) => (k === g.item ? neuf : k))); }
      else this.onText({ item: g.item, a: g.item ? g.item.a : toAnchor(geo, g.x, g.y) });
      return;
    }
    const xs = g.pts.map((p) => p[0]), ys = g.pts.map((p) => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], e = this.#unit(), l = this.last, now = performance.now();
    // Les traits d'un même mot ou chiffre partagent leur ancre : ils ne s'écartent pas quand la mise en page change.
    const proche = l && l.a && l.page === g.page && l.t === g.t && now - l.quand < 2500 && b[0] < l.b[2] + 4 * e && b[2] > l.b[0] - 4 * e && b[1] < l.b[3] + 3 * e && b[3] > l.b[1] - 3 * e && b[2] - b[0] < 14 * e;
    const s = strokeItem(geo, g.pts, { suite: proche ? l.a : null }); if (!s) { g.n.remove(); return; }
    this.last = { a: s.a, b: proche ? [Math.min(b[0], l.b[0]), Math.min(b[1], l.b[1]), Math.max(b[2], l.b[2]), Math.max(b[3], l.b[3])] : b, page: g.page, t: g.t, quand: now };
    this.#commit([...this.items, { t: g.t, c: this.ink[g.t], ...s }]);
  }
  #cancel() { const g = this.geste; if (!g) return; this.geste = null; this.items = g.avant; this.drawAll(); }
  /** Texte validé dans la fenêtre : vide = supprimé. */
  setText({ item, a }, v) {
    const t = v.trim(); if (item) { if (t !== item.v) this.#commit(t ? this.items.map((k) => (k === item ? { ...item, v: t } : k)) : this.items.filter((k) => k !== item)); }
    else if (t && a) this.#commit([...this.items, { t: 'texte', c: this.ink.texte, a, v: t }]);
  }
}
