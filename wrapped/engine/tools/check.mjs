// The checks from SPEC.md, each enforcing a lesson in LEARNINGS.md that can be
// enforced. `npm run wrapped -- <deck> check` runs them; export runs them first.
// A deck's config can waive a check for named slides (checks.waive: { check:
// [ids] }; a look-alike pair is waived when both are named), which is how a deck
// posted before the check existed can still be regenerated.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { WRAPPED, openDeck } from './lib.mjs';

// A pixel "changed" when a channel moves by more than this, out of 255. Scrims
// and fades move less; text, marks and particles move more.
export const CHANGED = 48;
// Frame 0 has to change this share of the central 1080×1350 from the empty
// background. The footer alone is about 0.1%; a kicker line is about 0.5%.
export const COVER_MIN = 0.01;
// Two frame 0s closer than this (mean absolute difference per channel, out of
// 255, at thumbnail size) can't be told apart in a picker. Two empty
// backgrounds of the same colour score under 1; one slide with a mark on screen
// against an empty one scores 3 to 6, and the mark shows. It doesn't see that
// two different particle clouds both read "2026".
export const LOOKALIKE_MAX = 2;
export const PEAK_MAX = 0.9;

/** Is a failure waived? `key` is a slide id, or two joined by a comma. */
export function isWaived(waive, check, key) {
    return key.split(',').every(id => (waive?.[check] ?? []).includes(id));
}

/** Share of pixels that changed between two RGBA buffers of the same size. */
export function changedShare(a, b, threshold = CHANGED) {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
        if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > threshold) n++;
    }
    return n / (a.length / 4);
}

/** Mean absolute difference per channel between two RGBA thumbnails. */
export function thumbDistance(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    return s / (a.length / 4 * 3);
}

// Runs in the page: each slide at t = 0, mid and end, frame 0 against its own
// background with nothing drawn over it, a thumbnail of frame 0, and its sound.
const IN_PAGE = async ({ shareSrc, threshold }) => {
    const changedShare = new Function(`return ${shareSrc}`)();
    const W = window.__wrapped, R = W.ctx.R, cb = W.ctx.cb, canvas = document.querySelector('canvas');
    W.state.busy = true; W.state.playing = false;
    const full = Object.assign(document.createElement('canvas'), { width: R.W, height: 1350 });
    const thumb = Object.assign(document.createElement('canvas'), { width: 54, height: 68 });
    const gf = full.getContext('2d', { willReadFrequently: true }), gt = thumb.getContext('2d', { willReadFrequently: true });
    const grab = () => { gf.drawImage(canvas, 0, cb, R.W, 1350, 0, 0, R.W, 1350); return gf.getImageData(0, 0, R.W, 1350).data; };
    const small = () => { gt.drawImage(canvas, 0, cb, R.W, 1350, 0, 0, 54, 68); return [...gt.getImageData(0, 0, 54, 68).data]; };
    const begin = R.begin, end = R.end;
    const slides = [];
    for (const s of Slides.list) {
        const errors = [];
        for (const t of [0, s.dur / 2, s.dur]) { try { W.render(s, t); } catch (e) { errors.push(`t=${t.toFixed(2)}: ${e.message}`); } }
        let rec = {};
        R.begin = function (a) { rec.b = a; return begin.call(this, a); };
        R.end = function (a) { rec.e = a; return end.call(this, a); };
        try { W.render(s, 0); } catch (e) { errors.push(`t=0: ${e.message}`); }
        R.begin = begin; R.end = end;
        const frame0 = grab(), thumb0 = small();
        R.begin(rec.b); R.end(rec.e);
        const bg = grab();
        const buf = await Sound.render(s, W.ctx);
        let peak = 0;
        for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
        slides.push({ id: s.id, frames: Math.round(s.dur * 30), errors, share: changedShare(frame0, bg, threshold), thumb: thumb0, peak });
    }
    const faces = [...document.fonts].map(f => ({ family: f.family.replace(/"/g, ''), status: f.status }));
    return { slides, faces };
};

/**
 * Runs every check on a deck at each of its formats' heights. Returns
 * { results: [{ check, ok, waived, detail }], ok }.
 */
export async function runChecks(deck, CFG, { log = console.log } = {}) {
    const results = [], waive = CFG.checks?.waive ?? {};
    const add = (check, ok, detail, key) => {
        const waived = !ok && isWaived(waive, check, key);
        results.push({ check, ok, waived, detail });
        log(`${ok ? 'ok  ' : waived ? 'waived' : 'FAIL'}  ${check.padEnd(9)} ${detail}`);
    };
    for (const h of [...new Set(Object.values(CFG.formats))]) {
        const errors = [];
        const { browser, page } = await openDeck(deck, `t=0&h=${h}&names=${CFG.names}`, {
            before: (p) => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); },
        });
        const { slides, faces } = await page.evaluate(IN_PAGE, { shareSrc: changedShare.toString(), threshold: CHANGED });
        await browser.close();
        log(`— at 1080×${h}`);
        add('errors', !errors.length, errors.length ? `page: ${errors.join('; ')}` : 'page: none', 'page');
        for (const s of slides) {
            add('errors', !s.errors.length, `${s.id}: ${s.errors.join('; ') || 'none at t = 0, mid, end'}`, s.id);
            add('frame0', s.share >= COVER_MIN, `${s.id}: ${(s.share * 100).toFixed(1)}% of frame 0 differs from its background (needs ${COVER_MIN * 100}%)`, s.id);
            add('peak', s.peak < PEAK_MAX, `${s.id}: audio peak ${s.peak.toFixed(3)}`, s.id);
        }
        let pairs = 0, closest = [Infinity];
        for (let i = 0; i < slides.length; i++) {
            for (let j = i + 1; j < slides.length; j++) {
                const d = thumbDistance(slides[i].thumb, slides[j].thumb);
                pairs++; if (d < closest[0]) closest = [d, slides[i].id, slides[j].id];
                if (d < LOOKALIKE_MAX) add('lookalike', false, `${slides[i].id} and ${slides[j].id}: frame 0s differ by ${d.toFixed(1)}/255`, `${slides[i].id},${slides[j].id}`);
            }
        }
        log(`      lookalike ${pairs} pairs, closest ${closest[1]} and ${closest[2]} at ${closest[0].toFixed(1)}/255 (needs ${LOOKALIKE_MAX})`);
        const reel = slides.reduce((a, s) => a + s.frames, 0) / 30;
        add('reel', reel <= CFG.reelLimit, `${reel.toFixed(1)} s of ${CFG.reelLimit} s`, 'reel');
        const families = new Set(faces.filter(f => f.status === 'loaded').map(f => f.family));
        const missing = ['Inter', 'Manrope'].filter(f => !families.has(f)), unloaded = faces.filter(f => f.status !== 'loaded');
        add('fonts', !missing.length && !unloaded.length, missing.length || unloaded.length
            ? `not loaded: ${[...missing, ...unloaded.map(f => `${f.family} (${f.status})`)].join(', ')}` : `vendored ${[...families].join(', ')} loaded`, 'fonts');
    }
    // Local only: with no names to scan against (CI), the scan says so and is skipped.
    try {
        const out = execFileSync('node', [join(WRAPPED, 'engine/tools/privacy.mjs')], { encoding: 'utf8' });
        add('privacy', true, out.trim().split('\n').at(-1), 'privacy');
    } catch (e) {
        if (e.status === 2) log('skip  privacy   no names to scan against here');
        else add('privacy', false, (e.stdout ?? e.message).trim().split('\n').join('; '), 'privacy');
    }
    return { results, ok: results.every(r => r.ok || r.waived) };
}
