import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
const DECK = new URL('../index.html', import.meta.url).href;
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: [...(process.env.SANDBOX_RUNTIME === '1' && process.platform === 'darwin' ? ['--single-process'] : []), '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(DECK + '?t=0&h=1350');
await page.waitForFunction(() => window.__wrapped, null, { timeout: 60000 });
const res = await page.evaluate(async () => {
  const out = [];
  for (const s of Slides.list) {
    const t0 = performance.now();
    const buf = await Sound.render(s, window.__wrapped.ctx);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let peak = 0, sum = 0; for (let i = 0; i < L.length; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); peak = Math.max(peak, v); sum += L[i] * L[i]; }
    // 16-bit WAV
    const n = L.length, b = new ArrayBuffer(44 + n * 4), v = new DataView(b);
    const w = (o, str) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    let bin = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
    out.push({ id: s.id, idx: Slides.list.indexOf(s) + 1, dur: s.dur, events: (s.sound?.(window.__wrapped.ctx) ?? []).length, peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(4), ms: Math.round(performance.now() - t0), wav: btoa(bin) });
  }
  const MB = window.Mediabunny, opts = { numberOfChannels: 2, sampleRate: 48000, bitrate: 160e3 };
  return { out, aac: await MB.canEncodeAudio('aac', opts), opus: await MB.canEncodeAudio('opus', opts) };
});
for (const r of res.out) { writeFileSync(`${out}/${String(r.idx).padStart(2, '0')}-${r.id}.wav`, Buffer.from(r.wav, 'base64')); console.log(String(r.idx).padStart(2), r.id.padEnd(18), 'dur', r.dur, 'events', String(r.events).padStart(4), 'peak', r.peak, 'rms', r.rms, r.ms + 'ms'); }
console.log('aac', res.aac, 'opus', res.opus);
await browser.close();
