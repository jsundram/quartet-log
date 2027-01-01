// npm run wrapped -- <deck> <data|export|all> [options]
//
//   data     the sheet → private/data-raw.csv (a snapshot) → private/data.js
//            --csv <path> (default archive/data-raw.csv). Refused for a frozen deck.
//   export   the Reel, stories, post and Highlight cover → output/, finished for
//            Instagram (AAC, capture dates), with output/manifest.json
//            --only reel,stories,post,cover   --slides id,id   --out <dir>
//   check    renders every slide headless and runs the checks in tools/check.mjs
//   all      data (unless frozen), then export
//
// BASE_TIME=YYYY-MM-DDTHH:MM fixes the capture dates; the manifest records it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { WRAPPED, deckDir, openDeck } from './tools/lib.mjs';
import { runChecks } from './tools/check.mjs';

const ROOT = resolve(WRAPPED, '..');
const { positionals: [deck, command = 'all'], values: opt } = parseArgs({
    allowPositionals: true,
    options: { csv: { type: 'string' }, only: { type: 'string' }, slides: { type: 'string' }, out: { type: 'string' } },
});
const DIR = deckDir(deck);
await import(pathToFileURL(join(DIR, 'deck.config.js')).href);
const CFG = globalThis.WRAPPED_CONFIG;
const PRIVATE = join(DIR, 'private');

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const run = (cmd, args, o = {}) => (execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...o }) ?? '').trim();

function data() {
    if (CFG.frozen) throw new Error(`${deck} is frozen (deck.config.js): its data.js is what was posted. Not rebuilding it.`);
    const csv = resolve(opt.csv ?? join(ROOT, 'archive/data-raw.csv')), snap = join(PRIVATE, 'data-raw.csv');
    mkdirSync(PRIVATE, { recursive: true });
    if (csv !== snap) copyFileSync(csv, snap);
    // Timestamps become days and hours in this zone, so it is part of the input.
    run('node', [join(DIR, 'build_data.mjs'), snap, String(CFG.year), join(PRIVATE, 'data.js')], { env: { ...process.env, TZ: CFG.timeZone }, stdio: 'inherit' });
    console.log(`data: ${relative(ROOT, snap)} → ${relative(ROOT, join(PRIVATE, 'data.js'))}`);
}

// One file per job: what it holds, at what height, and where it goes.
function jobs() {
    const ids = opt.slides ? opt.slides.split(',') : CFG.order, y = CFG.year, F = CFG.formats;
    const base = (id, h) => `${y}-${String(CFG.order.indexOf(id) + 1).padStart(2, '0')}-${id}-1080x${h}`;
    for (const id of ids) if (!CFG.order.includes(id)) throw new Error(`No slide "${id}" in ${deck}'s order.`);
    const all = [
        { kind: 'reel', dir: 'reel', file: `${y}-reel-1080x${F.reel}`, h: F.reel, slides: CFG.order, bitrate: 10e6 },
        ...ids.map(id => ({ kind: 'stories', dir: 'stories', file: base(id, F.stories), h: F.stories, slides: [id], bitrate: 14e6, hold: CFG.hold?.[id] })),
        ...ids.map(id => ({ kind: 'post', dir: 'post', file: base(id, F.post), h: F.post, slides: [id], bitrate: 14e6, hold: CFG.hold?.[id] })),
        { kind: 'cover', dir: '', file: `${y}-highlight-cover.png`, h: F.stories, slides: [CFG.order[0]] },
    ];
    // --slides reruns single-slide files; the Reel and the cover then come only by --only.
    const kinds = opt.only ? opt.only.split(',') : opt.slides ? ['stories', 'post'] : ['reel', 'stories', 'post', 'cover'];
    return all.filter(j => kinds.includes(j.kind));
}

// Streams a file the page made to disk, 8 MB at a time: a whole Reel won't fit one message.
const PAGE_SAVE = async ({ ids, bitrate, png, hold }) => {
    const W = window.__wrapped, list = ids.map(id => Slides.list.find(s => s.id === id));
    W.state.busy = true; document.getElementById('sound').checked = true;
    const r = png ? { blob: await W.pngBlob(list[0]), ext: 'png', audio: null } : await W.videoBlob(list, () => {}, bitrate, hold ?? 0);
    const u = new Uint8Array(await r.blob.arrayBuffer());
    const toB64 = (a) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
    for (let o = 0; o < u.length; o += 8 << 20) await window.__chunk(toB64(u.subarray(o, o + (8 << 20))), o === 0);
    return { ext: r.ext, audio: r.audio, bytes: u.length, names: W.state.names, background: new URLSearchParams(location.search).get('bg') || globalThis.WRAPPED_CONFIG.background };
};

async function exportAll() {
    const out = resolve(opt.out ?? join(DIR, 'output')), list = jobs();
    // Local time, as finish.sh reads it.
    const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    const baseTime = process.env.BASE_TIME ?? local.toISOString().slice(0, 16);
    // The code as it is when rendering starts, not after a 40-minute run.
    const commit = run('git', ['rev-parse', 'HEAD']) + (run('git', ['status', '--porcelain', '--', 'wrapped']) ? '-dirty' : '');
    const manifestPath = join(out, 'manifest.json');
    const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { files: {} };
    let target = null, browser = null, page = null, height = null, chromium = null;
    const append = (b64, first) => writeFileSync(target, Buffer.from(b64, 'base64'), { flag: first ? 'w' : 'a' });

    const done = [];
    for (const j of list) {
        // One page per height: the player sizes its canvas once, from ?h=.
        if (j.h !== height) {
            await browser?.close();
            ({ browser, page } = await openDeck(DIR, `t=0&h=${j.h}&names=${CFG.names}`, { before: (p) => p.exposeFunction('__chunk', append) }));
            height = j.h; chromium = browser.version();
        }
        mkdirSync(join(out, j.dir), { recursive: true });
        const t0 = Date.now(), png = j.kind === 'cover';
        target = join(out, j.dir, png ? j.file : `${j.file}.part`);
        const r = await page.evaluate(PAGE_SAVE, { ids: j.slides, bitrate: j.bitrate, png, hold: j.hold });
        const rel = join(j.dir, png ? j.file : `${j.file}.${r.ext}`);
        if (!png) renameSync(target, join(out, rel));
        done.push({ j, rel, r });
        console.log(`${rel}  ${(r.bytes / 1e6).toFixed(1)} MB  ${Math.round((Date.now() - t0) / 1000)} s`);
    }
    await browser?.close();

    // AAC and capture dates: within a folder the first slide is newest, so a
    // newest-first list is in deck order, however many files were redone.
    for (const { j, rel } of done.filter(d => d.rel.endsWith('.mp4'))) {
        const count = j.kind === 'reel' ? 1 : CFG.order.length - CFG.order.indexOf(j.slides[0]);
        run(join(WRAPPED, 'engine/tools/finish.sh'), [join(out, rel)], { env: { ...process.env, BASE_TIME: baseTime, COUNT: String(count) } });
    }

    const probe = (f, what) => run('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', f]);
    Object.assign(manifest, {
        deck, commit,
        config: sha(join(DIR, 'deck.config.js')), data: sha(join(PRIVATE, 'data.js')),
        vendor: Object.fromEntries(readdirSync(join(WRAPPED, 'engine/vendor')).filter(f => f.endsWith('.js')).map(f => [f, sha(join(WRAPPED, 'engine/vendor', f))])),
        toolchain: {
            node: process.version, playwright: JSON.parse(readFileSync(join(ROOT, 'node_modules/@playwright/test/package.json'), 'utf8')).version,
            chromium, ffmpeg: run('ffmpeg', ['-version']).split('\n')[0].replace(/ Copyright.*/, ''),
        },
        baseTime,
    });
    for (const { j, rel, r } of done) {
        const f = join(out, rel), video = !rel.endsWith('.png');
        manifest.files[rel] = {
            slides: j.slides, width: 1080, height: j.h, names: r.names, background: r.background, sound: video, ...(j.hold ? { hold: j.hold } : {}),
            ...(video ? {
                duration: Number(probe(f, ['-show_entries', 'format=duration'])),
                encodedAudio: r.audio, audio: probe(f, ['-select_streams', 'a', '-show_entries', 'stream=codec_name']),
            } : {}),
            sha256: sha(f),
        };
    }
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
    // Instagram wants AAC; the finish step is what guarantees it.
    const notAac = done.filter(d => !d.rel.endsWith('.png') && manifest.files[d.rel].audio !== 'aac').map(d => d.rel);
    if (notAac.length) throw new Error(`Not AAC after finishing: ${notAac.join(', ')}`);
    console.log(`export: ${done.length} files → ${relative(ROOT, out)}, manifest updated`);
}

async function check() {
    const { results, ok } = await runChecks(DIR, CFG);
    const failed = results.filter(r => !r.ok).length;
    console.log(`check: ${failed} failed, ${results.length - failed} passed`);
    if (!ok) throw new Error(`${deck} fails ${failed} check(s); see above.`);
}

const COMMANDS = {
    data,
    check,
    export: async () => { await check(); await exportAll(); },
    all: async () => { if (CFG.frozen) console.log(`data: skipped, ${deck} is frozen`); else data(); await check(); await exportAll(); },
};
if (!COMMANDS[command]) throw new Error(`Unknown command "${command}": ${Object.keys(COMMANDS).join(', ')}`);
await COMMANDS[command]();
