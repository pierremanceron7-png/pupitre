// Fabrique les icônes PNG à partir du dessin SVG (Chrome installé sur le PC).
import { chromium } from 'playwright-core'; import fs from 'node:fs';
const svg = fs.readFileSync(new URL('../docs/icons/icon.svg', import.meta.url), 'utf8'), out = (f) => new URL(`../docs/icons/${f}`, import.meta.url).pathname.slice(process.platform === 'win32' ? 1 : 0);
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
for (const [file, size, mask] of [['icon-192.png', 192], ['icon-512.png', 512], ['maskable-512.png', 512, true]]) {
  await p.setViewportSize({ width: size, height: size });
  const s = mask ? svg.replace('rx="104"', '').replace('<g id="art">', '<g id="art" transform="translate(56 56) scale(.78)">') : svg;
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${s}`);
  await p.screenshot({ path: decodeURIComponent(out(file)), omitBackground: true });
}
await b.close();
