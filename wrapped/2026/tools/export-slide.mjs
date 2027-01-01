// node export-slide.mjs <outfile-no-ext> <height> [slide id]: one slide as a video, the way the page's export writes it.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const DECK = new URL('../index.html', import.meta.url).href;
const [out, h, id = 'title'] = process.argv.slice(2);
const browser = await chromium.launch({ args: [...(process.env.SANDBOX_RUNTIME === '1' && process.platform === 'darwin' ? ['--single-process'] : []), '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto(`${DECK}?t=0&h=${h}&names=initials`);
await page.waitForFunction(() => window.__wrapped, null, { timeout: 60000 });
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
