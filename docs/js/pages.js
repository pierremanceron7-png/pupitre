// Affiche les pages gravées, place le curseur et tourne les pages.

import { placesOf } from './core/link.js';

/** PDF d'origine : part de la largeur d'écran à remplir avant d'accepter de couper une page en plusieurs vues. */
const REMPLIR = { petite: 0, normale: 0.78, grande: 0.97, 'très grande': 0.97 };
export const SIZES = { petite: 44, normale: 52, grande: 60, 'très grande': 70 };

export class Pages {
  constructor(root, { onMeasure, onSwipe, onState }) {
    this.root = root; this.onMeasure = onMeasure; this.onSwipe = onSwipe; this.onState = onState;
    this.worker = new Worker(new URL('./engrave-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.#receive(e.data);
    this.worker.onerror = (e) => this.onState('error', e.message || 'Le moteur de gravure ne démarre pas');
    this.token = 0; this.shown = -1; this.half = false;
    this.#reset();
    this.#gestures();
  }

  #reset() {
    for (const t of this.taches ?? []) t.cancel(); this.taches = new Set(); this.pdf = null;
    this.svgs = []; this.geo = []; this.els = new Map(); this.pageOf = []; this.shown = -1; this.halfOn = false;
    this.root.replaceChildren();
    this.cursor = document.createElement('div'); this.cursor.className = 'cursor'; this.cursor.hidden = true;
    this.startMark = document.createElement('div'); this.startMark.className = 'start-mark'; this.startMark.hidden = true;
    this.cut = document.createElement('div'); this.cut.className = 'cut'; this.cut.hidden = true;
    this.root.append(this.startMark, this.cursor, this.cut);
  }

  /** Grave la partition à la taille de l'écran ; firstMeasure = mesure à montrer en premier. */
  load(xml, score, { size, firstMeasure = 0, pdf = null }) {
    this.#reset();
    this.xml = xml; this.score = score;
    this.w = Math.max(320, this.root.clientWidth); this.h = Math.max(320, this.root.clientHeight);
    this.want = firstMeasure; this.complete = false; this.count = 0;
    if (pdf) { this.#loadPdf(pdf, size, firstMeasure); return; }
    this.worker.postMessage({ token: ++this.token, xml, width: this.w, height: this.h, scale: SIZES[size] ?? 52, firstMeasure });
    this.onState('loading');
  }

  /** Pages du PDF d'origine, entières si elles tiennent à l'écran, sinon coupées entre deux lignes de musique. */
  async #loadPdf({ doc, link }, size, firstMeasure) {
    const token = ++this.token, L = link.pages, M = 0.012 * link.w, x0 = Math.min(...L.map((p) => p.boite[0])) - M, x1 = Math.max(...L.map((p) => p.boite[2])) + M;
    const plein = this.w / (x1 - x0), bords = (p) => [p.boite[1] - M, ...p.coupes, p.boite[3] + M];
    // Répartit les lignes d'une page en k vues aussi égales que possible.
    const partage = (p, k) => { const b = bords(p), n = p.sys.length; let best = null; const va = (i, r, pris) => { if (r === 1) { const v = [...pris, [i, n]], h = Math.max(...v.map(([a, z]) => b[z] - b[a])); if (!best || h < best.h - 1) best = { h, v }; return; } for (let j = i + 1; j <= n - r + 1; j++) va(j, r - 1, [...pris, [i, j]]); }; va(0, k, []); return best; };
    const choix = (p, but) => { let r = null; for (let k = 1; k <= p.sys.length; k++) { r = partage(p, k); r.s = Math.min(plein, this.h / r.h); if (r.s >= but - 1e-6) break; } return r; };
    const S = Math.min(...L.map((p) => choix(p, REMPLIR[size] * plein).s));
    const vues = L.flatMap((p, i) => choix(p, S).v.map(([a, z]) => { const b = bords(p); return { page: i, a, z, y0: b[a], y1: b[z] }; }));
    this.pdf = { doc, link, S, x0, x1, vues, q: placesOf(this.score) }; this.svgs = vues; this.count = vues.length;
    link.mesures.forEach((m, i) => { this.pageOf[i] = m ? vues.findIndex((v) => v.page === m.p && m.s >= v.a && m.s < v.z) : this.pageOf[i - 1] ?? 0; });
    this.first = this.pageOf[Math.min(firstMeasure, link.mesures.length - 1)] ?? 0;
    this.show(this.first);
    try { await this.els.get(this.first).pret; } catch (e) { if (token === this.token) this.onState('error', e.message); return; }
    if (token !== this.token) return;
    this.onState('ready'); this.complete = true; this.onState('complete');
  }

  #mountPdf(i) {
    const { doc, link, S, x0, x1, vues, q } = this.pdf, v = vues[i], P = link.pages[v.page], el = document.createElement('div'), c = document.createElement('canvas');
    const W = (x1 - x0) * S, H = (v.y1 - v.y0) * S, gx = (this.w - W) / 2, gy = Math.max(0, (this.h - H) / 2), X = (x) => gx + (x - x0) * S, Y = (y) => gy + (y - v.y0) * S;
    const dpr = Math.min(3, window.devicePixelRatio || 1); el.className = 'page pdf'; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    Object.assign(c.style, { left: `${gx}px`, top: `${gy}px`, width: `${W}px`, height: `${H}px` }); el.append(c);
    const measures = new Map(), systems = [];
    for (let s = v.a; s < v.z; s++) {
      const T = P.sys[s].map(([a, b]) => ({ y0: Y(a), y1: Y(b) })), sys = { y0: T[0].y0, y1: T[T.length - 1].y1, first: Infinity };
      link.mesures.forEach((m, k) => { if (!m || m.p !== v.page || m.s !== s) return; sys.first = Math.min(sys.first, k); measures.set(k, { x0: X(m.x0), x1: X(m.x1), y0: sys.y0, y1: sys.y1, sys: systems.length, points: m.pts.map((x, j) => [q[k][j], X(x)]), staves: T.map((t) => ({ ...t, x0: X(m.x0), x1: X(m.x1) })) }); });
      // Voiles : pâlissent la portée d'une partie muette en mode Lecture.
      T.forEach((t, k) => { const e = (t.y1 - t.y0) / 4, a = k ? (T[k - 1].y1 + t.y0) / 2 : t.y0 - 5 * e, b = k < T.length - 1 ? (t.y1 + T[k + 1].y0) / 2 : t.y1 + 5 * e, o = document.createElement('i'); o.className = `voile v-${k === 0 ? 'md' : T.length >= 3 && k === T.length - 1 ? 'ped' : 'mg'}`; Object.assign(o.style, { left: `${gx}px`, width: `${W}px`, top: `${a}px`, height: `${b - a}px` }); el.append(o); });
      systems.push(sys);
    }
    this.geo[i] = { measures, systems };
    const taches = this.taches;
    el.pret = doc.getPage(P.n).then((p) => {
      if (!el.isConnected) return null;
      const k = (S * link.w * dpr) / p.getViewport({ scale: 1 }).width, t = p.render({ canvas: c, canvasContext: c.getContext('2d'), background: 'rgba(0,0,0,0)', viewport: p.getViewport({ scale: k, offsetX: -x0 * S * dpr, offsetY: -v.y0 * S * dpr }) });
      taches.add(t); el.tache = t;
      // Les lignes fines sortent en gris moyen : redessiner la page sur elle-même les renforce sans rien déplacer.
      return t.promise.then(() => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(c, 0, 0); }).finally(() => taches.delete(t));
    });
    el.pret.catch((e) => { if (e?.name !== 'RenderingCancelledException') this.onState('error', 'cette page du PDF ne se dessine pas'); });
    return el;
  }

  #receive(d) {
    if (d.token !== this.token) return;
    if (d.type === 'begin') { this.count = d.count; this.first = d.start; }
    else if (d.type === 'error') this.onState('error', d.message);
    else if (d.type === 'page') {
      this.svgs[d.index] = d.svg;
      // Verovio donne à d'autres éléments des identifiants tirés au hasard, parfois « m » suivi de chiffres : on les écarte.
      for (const m of d.svg.matchAll(/id="m(\d+)"/g)) if (+m[1] < this.score.measures.length) this.pageOf[+m[1]] = d.index;
      if (d.index === this.first) { this.show(d.index); this.onState('ready'); }
      else if (Math.abs(d.index - this.shown) <= 1) this.#mount(d.index);
    } else if (d.type === 'done') { this.complete = true; this.onState('complete'); }
  }

  /** Met la page dans le document (invisible) et relève la place des mesures et des notes. */
  #mount(i) {
    if (this.els.has(i) || !this.svgs[i]) return this.els.get(i);
    if (this.pdf) { const el = this.#mountPdf(i); this.root.insertBefore(el, this.startMark); this.els.set(i, el); this.onMount?.(i); return el; }
    const el = document.createElement('div');
    el.className = 'page'; el.innerHTML = this.svgs[i];
    this.root.insertBefore(el, this.startMark);
    this.els.set(i, el);
    const box = this.root.getBoundingClientRect();
    const rel = (r) => ({ x0: r.left - box.left, x1: r.right - box.left, y0: r.top - box.top, y1: r.bottom - box.top });
    const heads = [...el.querySelectorAll('g.notehead')].map((h) => rel(h.getBoundingClientRect()));
    const systems = [];
    const measures = new Map();
    for (const sys of el.querySelectorAll('g.system')) {
      const s = { y0: Infinity, y1: -Infinity, first: Infinity };
      for (const m of sys.querySelectorAll('g.measure')) {
        const idx = +m.id.slice(1);
        const staves = [...m.querySelectorAll(':scope > g.staff')].map((st) => {
          // Les cinq lignes seulement : les notes hors portée fausseraient le cadre.
          const ps = [...st.children].filter((c) => c.tagName === 'path').map((c) => rel(c.getBoundingClientRect()));
          return ps.length ? { x0: Math.min(...ps.map((p) => p.x0)), x1: Math.max(...ps.map((p) => p.x1)), y0: Math.min(...ps.map((p) => p.y0)), y1: Math.max(...ps.map((p) => p.y1)) } : rel(st.getBoundingClientRect());
        });
        const r = { x0: Math.min(...staves.map((a) => a.x0)), x1: Math.max(...staves.map((a) => a.x1)), y0: staves[0].y0, y1: staves[staves.length - 1].y1, sys: systems.length, points: [], staves };
        const at = new Map();
        for (const n of m.querySelectorAll('g.note, g.rest, g.mRest')) {
          const q = this.score.noteQ[+/^n(\d+)$/.exec(n.id)?.[1]];
          if (!(q >= 0)) continue;
          const head = n.querySelector('g.notehead') ?? n;
          const b = head.getBoundingClientRect();
          if (!b.width) continue;
          const x = (b.left + b.right) / 2 - box.left;
          at.set(q, Math.min(at.get(q) ?? Infinity, x));
        }
        r.points = [...at].sort((a, b) => a[0] - b[0]);
        measures.set(idx, r);
        s.y0 = Math.min(s.y0, r.y0); s.y1 = Math.max(s.y1, r.y1); s.first = Math.min(s.first, idx);
        // Numéro de mesure : on le remonte s'il touche une note.
        const num = m.querySelector('g.mNum');
        if (num) {
          const b = rel(num.getBoundingClientRect());
          const hit = heads.filter((h) => h.x1 > b.x0 - 12 && h.x0 < b.x1 + 12 && h.y1 > b.y0 - 2 && h.y0 < b.y1 + 2);
          if (hit.length) {
            const dy = Math.min(...hit.map((h) => h.y0)) - 8 - b.y1;
            num.setAttribute('transform', `translate(0 ${dy / num.getScreenCTM().d})`);
          }
        }
      }
      systems.push(s);
    }
    this.geo[i] = { measures, systems };
    this.onMount?.(i);
    return el;
  }

  /** Montre la page i (et prépare ses voisines). */
  show(i, animate = true) {
    if (i < 0 || i >= this.count || !this.svgs[i]) return;
    this.#clearHalf();
    if (i !== this.shown) {
      const el = this.#mount(i), old = this.els.get(this.shown);
      for (const p of this.els.values()) p.classList.remove('on', 'leaving');
      if (old && animate) old.classList.add('leaving');
      el.classList.add('on');
      this.shown = i;
      for (const [k, p] of this.els) if (Math.abs(k - i) > 1) { p.tache?.cancel(); p.remove(); this.els.delete(k); }
      this.#mount(i + 1); this.#mount(i - 1);
    }
    this.#placeStart();
  }

  #clearHalf() {
    if (!this.halfOn) return;
    this.halfOn = false; this.cut.hidden = true;
    for (const p of this.els.values()) { p.classList.remove('peek'); p.style.clipPath = ''; }
  }

  /** Demi-page : le haut montre déjà la page suivante pendant qu'on joue le bas. */
  #peek(i, y) {
    if (this.halfOn) return;
    const next = this.#mount(i + 1), cur = this.els.get(i);
    if (!next) return;
    this.halfOn = true;
    next.classList.add('peek');
    next.style.clipPath = `inset(0 0 calc(100% - ${y}px) 0)`;
    cur.style.clipPath = `inset(${y}px 0 0 0)`;
    this.cut.style.top = `${y}px`; this.cut.hidden = false;
    this.#placeStart();
  }

  pageOfMeasure(mi) { return this.pageOf[mi] ?? -1; }

  /**
   * Suit la position q. `ahead` = avance de la tourne, en noires.
   * Rend la page affichée.
   */
  follow(q, mi, ahead) {
    const page = this.pageOfMeasure(mi);
    if (page < 0) return;
    const ms = this.score.measures, geo = this.geo[page];
    const lastOfPage = this.#lastMeasure(page);
    const endQ = ms[lastOfPage].startQ + ms[lastOfPage].lenQ;
    const sysCount = geo?.systems.length ?? 1;
    const halfMode = this.half && sysCount > 1;
    if (!halfMode && page + 1 < this.count && q >= endQ - ahead) this.show(page + 1);
    else this.show(page);
    if (halfMode && this.shown === page && page + 1 < this.count) {
      const last = geo.systems[sysCount - 1];
      if (mi >= last.first) this.#peek(page, (geo.systems[sysCount - 2].y1 + last.y0) / 2);
    }
    this.#placeCursor(q, mi, page);
  }

  #lastMeasure(page) {
    let last = 0;
    for (let i = 0; i < this.pageOf.length; i++) if (this.pageOf[i] === page) last = i;
    return last;
  }

  #placeCursor(q, mi, page) {
    const c = this.cursor;
    if (page !== this.shown) {
      // La page vient de tourner en avance : le curseur attend au début de la nouvelle page.
      const g = this.geo[this.shown], m = g && g.measures.get(this.#firstMeasure(this.shown));
      if (!m) { c.hidden = true; return; }
      c.classList.add('waiting'); this.#put(c, m.points[0]?.[1] ?? m.x0, m); return;
    }
    const m = this.geo[page]?.measures.get(mi);
    if (!m) { c.hidden = true; return; }
    c.classList.remove('waiting');
    const ms = this.score.measures[mi], end = ms.startQ + ms.lenQ;
    const pts = m.points.length ? m.points : [[ms.startQ, m.x0 + 12]];
    let x = pts[0][1];
    for (let k = 0; k < pts.length; k++) {
      const [qa, xa] = pts[k], [qb, xb] = pts[k + 1] ?? [end, m.x1 - 4];
      if (q >= qa) x = qb > qa ? xa + (Math.max(0, xb - xa) * Math.min(1, (q - qa) / (qb - qa))) : xa;
    }
    this.#put(c, x, m);
  }

  #put(el, x, m) {
    el.hidden = false;
    el.style.height = `${m.y1 - m.y0 + 36}px`;
    el.style.transform = `translate(${x}px, ${m.y0 - 18}px)`;
  }

  #firstMeasure(page) { return Math.max(0, this.pageOf.indexOf(page)); }
  hideCursor() { this.cursor.hidden = true; }

  /** Cadre autour de la mesure de départ choisie. */
  setStart(mi) { this.startMi = mi; this.#placeStart(); }
  #placeStart() {
    const el = this.startMark, m = this.geo[this.shown]?.measures.get(this.startMi);
    const masked = this.halfOn && m && m.sys < this.geo[this.shown].systems.length - 1;
    if (this.startMi == null || !m || masked) { el.hidden = true; return; }
    el.hidden = false;
    Object.assign(el.style, { left: `${m.x0}px`, width: `${m.x1 - m.x0}px`, top: `${m.y0 - 22}px`, height: `${m.y1 - m.y0 + 44}px` });
  }

  #hit(x, y) {
    // En demi-page, le haut de l'écran appartient à la page suivante.
    const peekY = this.halfOn ? parseFloat(this.cut.style.top) : -1;
    const g = this.geo[y < peekY ? this.shown + 1 : this.shown];
    if (!g) return -1;
    let best = -1, bd = 70;     // marge de tolérance pour un doigt pressé
    for (const [mi, m] of g.measures) {
      const dx = x < m.x0 ? m.x0 - x : x > m.x1 ? x - m.x1 : 0, dy = y < m.y0 ? m.y0 - y : y > m.y1 ? y - m.y1 : 0;
      const d = Math.hypot(dx * 2, dy);
      if (d < bd) { bd = d; best = mi; }
    }
    return best;
  }

  #gestures() {
    let p = null;
    this.root.addEventListener('pointerdown', (e) => { if (e.isPrimary && !this.locked) p = { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
    this.root.addEventListener('pointercancel', () => { p = null; });
    this.root.addEventListener('pointerup', (e) => {
      if (!p || !e.isPrimary) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = e.timeStamp - p.t; p = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) { this.onSwipe(dx < 0 ? 1 : -1); return; }
      if (Math.hypot(dx, dy) > 24 || dt > 900) return;
      const b = this.root.getBoundingClientRect();
      const mi = this.#hit(e.clientX - b.left, e.clientY - b.top);
      if (mi >= 0) this.onMeasure(mi);
    });
  }
}
