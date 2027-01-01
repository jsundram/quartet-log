// Runs the page's own "Everything" export headlessly, streaming each file into outDir.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const DECK = new URL('../index.html', import.meta.url).href;
const outDir = process.argv[2];
const browser = await chromium.launch({ args: [...(process.env.SANDBOX_RUNTIME === '1' && process.platform === 'darwin' ? ['--single-process'] : []), '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.exposeFunction('__save', (path, b64, first) => {
  const f = join(outDir, path); mkdirSync(dirname(f), { recursive: true });
  (first ? writeFileSync : appendFileSync)(f, Buffer.from(b64, 'base64'));
});
await page.goto(DECK + '?t=0&h=1920&names=initials');
await page.waitForFunction(() => window.__wrapped, null, { timeout: 60000 });
await page.evaluate(() => {
  const toB64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const dirFor = (path) => ({
    getDirectoryHandle: async (n) => dirFor(path + n + '/'),
    getFileHandle: async (n) => ({ createWritable: async () => ({
      write: async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); for (let o = 0; o < u.length || o === 0; o += 8 << 20) { await window.__save(path + n, toB64(u.subarray(o, o + (8 << 20))), o === 0); if (!u.length) break; } },
      close: async () => {},
    }) }),
  });
  window.showDirectoryPicker = async () => dirFor('');
});
const t0 = Date.now();
await page.click('#everything');
await page.waitForFunction(() => /^(Saved|Failed)/.test(document.getElementById('status').textContent), null, { timeout: 0, polling: 5000 });
console.log(await page.evaluate(() => document.getElementById('status').textContent), `(${Math.round((Date.now() - t0) / 60000)} min)`);
await browser.close();
