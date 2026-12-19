// Petit lecteur XML sans dépendance : il marche dans la page, dans un worker et dans Node.
// (DOMParser n'existe pas dans les workers.)

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.indexOf('&') < 0 ? s : s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return ENT[e] ?? m;
});

export class XNode {
  constructor(tag, attrs) { this.tag = tag; this.attrs = attrs; this.children = []; this.text = ''; }
  get(name) { return this.attrs[name]; }
  child(tag) { for (const c of this.children) if (c.tag === tag) return c; return null; }
  all(tag) { return this.children.filter((c) => c.tag === tag); }
  /** Texte d'un descendant désigné par un chemin « a/b/c ». */
  textOf(path) {
    let n = this;
    for (const t of path.split('/')) { n = n.child(t); if (!n) return null; }
    return n.text.trim();
  }
  num(path, def = null) { const t = this.textOf(path); if (t === null || t === '') return def; const v = parseFloat(t); return Number.isFinite(v) ? v : def; }
  /** Parcourt tous les descendants portant ce nom. */
  *walk(tag) { for (const c of this.children) { if (c.tag === tag) yield c; yield* c.walk(tag); } }
}

export function parseXml(src) {
  const root = new XNode('#doc', {});
  const stack = [root];
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) { const t = src.slice(i, lt); if (t.trim()) stack[stack.length - 1].text += decode(t); }
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt); i = e < 0 ? n : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); stack[stack.length - 1].text += src.slice(lt + 9, e < 0 ? n : e); i = e < 0 ? n : e + 3; continue; }
    if (src[lt + 1] === '?') { const e = src.indexOf('?>', lt); i = e < 0 ? n : e + 2; continue; }
    if (src[lt + 1] === '!') { // DOCTYPE, avec ou sans sous-ensemble interne
      let d = 0, j = lt;
      for (; j < n; j++) { const c = src[j]; if (c === '[') d++; else if (c === ']') d--; else if (c === '>' && d <= 0) break; }
      i = j + 1; continue;
    }
    // fin de balise, en tenant compte des guillemets
    let j = lt + 1, q = '';
    for (; j < n; j++) { const c = src[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    if (j >= n) throw new Error('XML incomplet');
    if (src[lt + 1] === '/') {
      const name = src.slice(lt + 2, j).trim();
      if (stack.length < 2 || stack[stack.length - 1].tag !== name) throw new Error(`XML mal formé près de </${name}>`);
      stack.pop();
    } else {
      const self = src[j - 1] === '/';
      const body = src.slice(lt + 1, self ? j - 1 : j);
      const m = /^[^\s]+/.exec(body);
      const attrs = {};
      const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      re.lastIndex = m[0].length;
      for (let a; (a = re.exec(body));) attrs[a[1]] = decode(a[3] ?? a[4] ?? '');
      const node = new XNode(m[0], attrs);
      stack[stack.length - 1].children.push(node);
      if (!self) stack.push(node);
    }
    i = j + 1;
  }
  if (stack.length !== 1) throw new Error(`XML incomplet : <${stack[stack.length - 1].tag}> n'est pas refermé`);
  return root.children[0];
}
