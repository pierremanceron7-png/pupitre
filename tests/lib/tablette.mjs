// Ouvre l'application dans Chrome avec l'écran d'une Galaxy Tab A9+ (1920 x 1200, densité 1,5).
import { chromium } from 'playwright-core';
import { serve } from '../../tools/serve.mjs';
export async function tablette({ args = [], portrait = false, port = 0, sw = 'block' } = {}) {
  const server = await serve(port), url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ channel: 'chrome', args });
  const [w, h] = portrait ? [800, 1280] : [1280, 800];
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true, permissions: ['microphone'], serviceWorkers: sw, locale: 'fr-FR' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()} ${m.text()}`); });
  await page.goto(url);
  return { server, browser, ctx, page, errors, url, close: async () => { await browser.close(); server.close(); } };
}
export async function ouvrir(page, titre) {
  await page.locator('#pieces .open', { hasText: titre }).first().tap();
  await page.waitForFunction(() => !document.getElementById('stand').hidden && !document.getElementById('play').disabled && document.querySelector('.page.on g.measure'), null, { timeout: 60000 });
}
