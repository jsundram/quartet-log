// node export-slide.mjs <deck> <outfile-no-ext> <height> [slide id]: one slide as a video, the way the page's export writes it.
import { writeFileSync } from 'node:fs';
import { openDeck } from './lib.mjs';
const [deck, out, h, id = 'title'] = process.argv.slice(2);
const { browser, page } = await openDeck(deck, `t=0&h=${h}&names=initials`);
const r = await page.evaluate(async (id) => {
  const W = window.__wrapped, s = Slides.list.find(x => x.id === id);
  W.state.busy = true; document.getElementById('sound').checked = true;
  const { blob, ext, audio } = await W.videoBlob(s, () => {});
  const u = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return { ext, audio, b64: btoa(bin) };
}, id);
writeFileSync(`${out}.${r.ext}`, Buffer.from(r.b64, 'base64'));
console.log('wrote', `${out}.${r.ext}`, r.audio);
await browser.close();
