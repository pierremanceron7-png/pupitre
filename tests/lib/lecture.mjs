// Rend dans Chrome, hors temps réel, exactement ce que le mode Lecture fait entendre.
import { tablette } from './tablette.mjs';
/** essais : [{ fichier, de, sec, vitesse, jeux }] → [{ son (mono 16 kHz), crete, fort (RMS par seconde) }] */
export async function rendre(essais) {
  const A = await tablette(), { page } = A;
  try {
    return await Promise.all(essais.map(async (e) => {
      const r = await page.evaluate(async ({ fichier, de = 0, sec, vitesse = 1, jeux = 'auto' }) => {
        const [{ Organ }, { buildPlaylist }, { pipeSound }, { parseScore }, { buildTimeline }] = await Promise.all(['player.js', 'core/playlist.js', 'core/pipes.js', 'core/score.js', 'core/timeline.js'].map((m) => import(`/js/${m}`)));
        const s = parseScore(await (await fetch(`/scores/${encodeURIComponent(fichier)}`)).text()), tl = buildTimeline(s), pl = buildPlaylist(s, tl, jeux), SR = 48000, ctx = new OfflineAudioContext(2, SR * sec, SR), t0 = tl.toSec(de), sons = new Map(), at = (t) => Math.max(0, (t - t0) / vitesse);
        const ev = pl.events.filter((x) => x.off > t0 + 0.05 && at(x.on) < sec);
        for (const x of ev) if (!sons.has(x.id)) { const p = pipeSound(x.reg, x.pied, x.midi, SR), b = new AudioBuffer({ length: p.data.length, sampleRate: SR }); b.copyToChannel(p.data, 0); sons.set(x.id, { ...p, buffer: b }); }
        const o = new Organ(ctx, sons); o.force(pl.force(t0), 0, true); for (let t = 0.05; t < sec; t += 0.1) o.force(pl.force(t0 + t * vitesse), t);
        for (const x of ev) o.release(o.press(x, at(x.on)), Math.max(at(x.on) + 0.03, at(x.off)));
        const b = await ctx.startRendering(), g = b.getChannelData(0), d = b.getChannelData(1); let crete = 0; const fort = new Array(sec).fill(0), y = new Int16Array(Math.floor(g.length / 3));
        for (let i = 0; i < g.length; i++) { crete = Math.max(crete, Math.abs(g[i]), Math.abs(d[i])); fort[Math.floor(i / SR)] += (g[i] ** 2 + d[i] ** 2) / 2 / SR; }
        const h = []; let hs = 0; for (let i = -31; i <= 31; i++) { const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / 32), v = w * (i ? Math.sin(2 * Math.PI * 0.145 * i) / (Math.PI * i) : 0.29); h.push(v); hs += v; }
        for (let k = 0; k < y.length; k++) { let v = 0; for (let j = 0; j < 63; j++) { const p = 3 * k + j - 31; if (p >= 0 && p < g.length) v += h[j] * (g[p] + d[p]); } y[k] = Math.max(-32768, Math.min(32767, (v / hs / 2) * 32767)); }
        const u = new Uint8Array(y.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return { b64: btoa(t), crete, fort: fort.map(Math.sqrt) };
      }, e);
      const raw = Buffer.from(r.b64, 'base64'), y = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); return { son: Float32Array.from(y, (v) => v / 32768), crete: r.crete, fort: r.fort };
    }));
  } finally { await A.close(); }
}
