// node shoot.mjs <deck> <outdir> <height> <id,id,...> [t]: a PNG of each slide at t, or at its still.
import { writeFileSync, mkdirSync } from 'node:fs';
import { openDeck } from './lib.mjs';
const [deck, out, h, ids, tArg] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const { browser, page } = await openDeck(deck, `t=0&h=${h}${process.env.NAMES ? "&names=" + process.env.NAMES : ""}${process.env.BG ? "&bg=" + process.env.BG : ""}`);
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
