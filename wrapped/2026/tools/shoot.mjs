// node shoot.mjs <outdir> <height> <id,id,...> [t]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
const DECK = new URL('../index.html', import.meta.url).href;
const [out, h, ids, tArg] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: [...(process.env.SANDBOX_RUNTIME === '1' && process.platform === 'darwin' ? ['--single-process'] : []), '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto(`${DECK}?t=0&h=${h}${process.env.NAMES ? "&names=" + process.env.NAMES : ""}${process.env.BG ? "&bg=" + process.env.BG : ""}`);
await page.waitForFunction(() => window.__wrapped, null, { timeout: 60000 });
for (const id of ids.split(',')) {
  const url = await page.evaluate(([id, tArg]) => {
    const i = Slides.list.findIndex(s => s.id === id), s = Slides.list[i];
    window.__wrapped.go(i, tArg ? Number(tArg) : s.still);
    window.__wrapped.state.playing = false; window.__wrapped.state.busy = true;
    window.__wrapped.render(s, tArg ? Number(tArg) : s.still);
    return document.querySelector('canvas').toDataURL('image/png');
  }, [id, tArg]);
  writeFileSync(`${out}/${id}${tArg ? '-' + tArg : ''}-${h}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
