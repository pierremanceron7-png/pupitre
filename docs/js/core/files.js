// Lecture des fichiers choisis : .musicxml, .xml ou .mxl (MusicXML compressé).

const u16 = (d, o) => d.getUint16(o, true), u32 = (d, o) => d.getUint32(o, true);

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function unzip(buf) {
  const d = new DataView(buf), files = new Map();
  let e = buf.byteLength - 22;
  while (e >= 0 && u32(d, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Fichier .mxl illisible');
  let o = u32(d, e + 16);
  for (let i = u16(d, e + 10); i > 0; i--) {
    if (u32(d, o) !== 0x02014b50) throw new Error('Fichier .mxl illisible');
    const method = u16(d, o + 10), size = u32(d, o + 20), nl = u16(d, o + 28), local = u32(d, o + 42);
    const name = new TextDecoder().decode(new Uint8Array(buf, o + 46, nl));
    const start = local + 30 + u16(d, local + 26) + u16(d, local + 28);
    files.set(name, async () => { const raw = new Uint8Array(buf.slice(start, start + size)); return method === 8 ? inflate(raw) : raw; });
    o += 46 + nl + u16(d, o + 30) + u16(d, o + 32);
  }
  return files;
}

function decodeXml(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const enc = /encoding=["']([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try { return new TextDecoder(enc).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

export async function readScoreFile(buf) {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x50 || b[1] !== 0x4b) return decodeXml(b);
  const files = await unzip(buf);
  let name = null;
  const c = files.get('META-INF/container.xml');
  if (c) name = /full-path\s*=\s*["']([^"']+)/.exec(decodeXml(await c()))?.[1];
  if (!files.has(name)) name = [...files.keys()].find((n) => !n.startsWith('META-INF') && /\.(musicxml|xml)$/i.test(n));
  if (!name) throw new Error('Aucune partition dans ce fichier .mxl');
  return decodeXml(await files.get(name)());
}

/** Titre lisible : celui de la partition, sinon le nom du fichier nettoyé. */
export function niceTitle(title, fileName) {
  if (title && !/\.(xml|mxl|musicxml|pdf)$/i.test(title)) return title;
  return fileName.normalize('NFC').replace(/\.(musicxml|xml|mxl)$/i, '').replace(/(?<!\p{L})(orgue|corrig[ée]e?)(?!\p{L})/giu, '').replace(/[_\s]+/g, ' ').trim() || fileName;
}
