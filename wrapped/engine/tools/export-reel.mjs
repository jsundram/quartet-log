// node export-reel.mjs <deck> <outfile> [n]: the whole deck (or its first n slides) as one 1080x1920 video,
// encoded by the page's own videoBlob and streamed to disk in chunks.
import { writeFileSync, appendFileSync } from 'node:fs';
import { openDeck } from './lib.mjs';
const [deck, out, n] = process.argv.slice(2);
const { browser, page } = await openDeck(deck, 't=0&h=1920&names=initials', {
  before: (p) => p.exposeFunction('__save', (b64, first) => (first ? writeFileSync : appendFileSync)(out, Buffer.from(b64, 'base64'))),
});
const t0 = Date.now();
const r = await page.evaluate(async (n) => {
  const W = window.__wrapped, list = n ? Slides.list.slice(0, n) : Slides.list;
  W.state.busy = true; document.getElementById('sound').checked = true;
  const { blob, audio } = await W.videoBlob(list, () => {}, 10e6);
  const u = new Uint8Array(await blob.arrayBuffer());
  const toB64 = (a) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
  for (let o = 0; o < u.length; o += 8 << 20) await window.__save(toB64(u.subarray(o, o + (8 << 20))), o === 0);
  return { bytes: u.length, audio };
}, n ? Number(n) : 0);
console.log('wrote', out, r, `${Math.round((Date.now() - t0) / 60000)} min`);
await browser.close();
