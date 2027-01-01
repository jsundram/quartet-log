// The player: preview, scrub and the save buttons, for whichever deck's
// index.html loads it. The deck supplies WRAPPED (its data), WRAPPED_CONFIG,
// Slides and Names; Exporter does the encoding. Classic scripts, so the page
// works from file://.
'use strict';

(async () => {
    const $ = (id) => document.getElementById(id);
    const D = window.WRAPPED, CFG = globalThis.WRAPPED_CONFIG;
    if (!D) { document.body.innerHTML = '<p class="err">No private/data.js: run the deck’s build_data.mjs</p>'; return; }
    document.title = `${CFG.brand} ${D.year}`;
    $('deckTitle').textContent = document.title;
    $('through').textContent = `Data through ${D.through}`;

    // Each quote is a classic script too, named in the config, so a deck brings its own music.
    const load = (src) => new Promise((ok, fail) => {
        const el = document.createElement('script');
        el.src = src; el.onload = ok; el.onerror = () => fail(new Error(`Couldn't load ${src}`));
        document.head.append(el);
    });
    try { await Promise.all(Object.values(CFG.quotes ?? {}).map(q => load(`quotes/${q}.js`))); }
    catch (e) { document.body.innerHTML = `<p class="err">${e.message}</p>`; throw e; }
    const quotes = Object.fromEntries(Object.entries(CFG.quotes ?? {}).map(([role, q]) => [role, Sound.quotes[q]]));

    // Canvas text needs the faces loaded before a slide samples its glyphs.
    const fonts = ['800 100px Manrope', '700 100px Manrope', '400 20px Inter', '500 20px Inter', '600 20px Inter', '700 20px Inter'];
    await Promise.race([Promise.all(fonts.map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 3000))]);

    const canvas = $('c');
    let R;
    try { R = new Engine.Renderer(canvas); }
    catch (e) { document.body.innerHTML = `<pre class="err">${e.message}</pre>`; throw e; }

    const params = new URLSearchParams(location.search);
    const state = {
        i: Math.max(0, Slides.list.findIndex(s => s.id === params.get('slide'))),
        t: Number(params.get('t') ?? 0), playing: !params.has('t'),
        names: params.get('names') ?? CFG.names, busy: false,
    };

    // Initials are drawn as monogram badges rather than as text.
    const ctx = { R, D, quotes, cache: {}, seed: 3.7, cb: 0, name: (i, shown) => Names.label(D, i, shown, state.names), get initials() { return state.names === 'initials'; } };
    function setFormat(h) {
        R.resize(1080, h);
        ctx.cb = (h - 1350) / 2;
        $('stage').style.setProperty('--ar', `1080 / ${h}`);
    }
    setFormat(Number(params.get('h') ?? CFG.formats.reel));
    $('format').value = String(R.H);
    $('names').value = state.names;
    $('postSize').value = String(CFG.formats.post);
    for (const s of Slides.list) s.init(ctx);

    // ---- UI ----
    const list = $('list'), bars = $('bars');
    Slides.list.forEach((s, i) => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.textContent = `${i + 1}. ${s.name}`; b.onclick = () => go(i);
        li.append(b); list.append(li);
        const bar = document.createElement('i'); bar.append(document.createElement('b')); bars.append(bar);
    });
    function go(i, t = 0) {
        state.i = (i + Slides.list.length) % Slides.list.length; state.t = t;
        [...list.querySelectorAll('button')].forEach((b, k) => b.classList.toggle('on', k === state.i));
        soundSync();
    }

    // ---- sound preview ----
    // The slide's audio is rendered once, then played from wherever the slide
    // is; anything that moves the playhead restarts it there. Browsers allow
    // sound only after a click, so the first one starts it.
    let actx = null, voice = null, token = 0;
    async function soundSync() {
        const my = ++token;
        if (voice) { try { voice.stop(); } catch { /* already ended */ } voice = null; }
        if (!$('sound').checked || !state.playing || state.busy) return;
        actx ??= new AudioContext({ sampleRate: Sound.SR });
        if (actx.state === 'suspended') { try { await actx.resume(); } catch { return; } }
        const buf = await Sound.render(Slides.list[state.i], ctx);
        if (my !== token || actx.state !== 'running') return;
        voice = actx.createBufferSource(); voice.buffer = buf; voice.connect(actx.destination);
        voice.start(0, Math.min(state.t, buf.duration));
    }
    go(state.i, state.t);
    $('prev').onclick = () => go(state.i - 1);
    $('next').onclick = () => go(state.i + 1);
    $('restart').onclick = () => { state.t = 0; soundSync(); };
    $('sound').onchange = () => soundSync();
    addEventListener('pointerdown', () => { if (!voice) setTimeout(soundSync, 0); });
    const setPlaying = (p) => { state.playing = p; $('play').textContent = p ? 'Pause' : 'Play'; soundSync(); };
    setPlaying(state.playing);
    $('play').onclick = () => setPlaying(!state.playing);
    $('scrub').oninput = (e) => { setPlaying(false); state.t = Number(e.target.value) * Slides.list[state.i].dur; };
    $('format').onchange = (e) => setFormat(Number(e.target.value));
    $('names').onchange = (e) => { state.names = e.target.value; };
    addEventListener('keydown', (e) => {
        if (e.target.tagName === 'SELECT') return;
        if (e.key === 'ArrowRight') go(state.i + 1);
        else if (e.key === 'ArrowLeft') go(state.i - 1);
        else if (e.key === ' ') { e.preventDefault(); setPlaying(!state.playing); }
    });

    const render = (slide, t) => slide.render(Math.min(t, slide.dur), ctx);

    // ---- loop ----
    let last = performance.now();
    function frame(now) {
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (!state.busy) {
            const s = Slides.list[state.i];
            if (state.playing) { state.t += dt; if (state.t >= s.dur) go(state.i + 1); }
            render(Slides.list[state.i], state.t);
            const k = state.t / Slides.list[state.i].dur;
            [...bars.children].forEach((b, j) => { b.firstChild.style.width = (j < state.i ? 100 : j === state.i ? k * 100 : 0) + '%'; });
            $('scrub').value = String(k);
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // ---- saving ----
    const fileBase = (s) => `${D.year}-${String(Slides.list.indexOf(s) + 1).padStart(2, '0')}-${s.id}-${R.W}x${R.H}`;
    const status = (msg) => { $('status').textContent = msg; };
    function busy(on) { state.busy = on; for (const id of ['png', 'mp4', 'all', 'reel', 'stories', 'post', 'everything']) $(id).disabled = on; $('prog').hidden = !on; soundSync(); }

    const pngBlob = (s) => Exporter.png(canvas, render, s);

    // The checkbox decides whether videos have sound; Exporter does the encoding.
    const videoBlob = (slides, onProgress, bitrate = 14e6, hold = 0) =>
        Exporter.video({ canvas, R, ctx, render, slides, onProgress, bitrate, hold, sound: $('sound').checked });

    function download(blob, name) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }

    async function run(task) {
        if (state.busy) return;
        busy(true);
        try { await task(); } catch (e) { status('Failed: ' + e.message); console.error(e); }
        finally { busy(false); }
    }

    $('png').onclick = () => run(async () => {
        const s = Slides.list[state.i];
        download(await pngBlob(s), fileBase(s) + '.png'); status('Saved ' + fileBase(s) + '.png');
    });
    $('mp4').onclick = () => run(async () => {
        const s = Slides.list[state.i];
        const { blob, ext, audio } = await videoBlob(s, (k) => { $('prog').value = k; status(`Rendering ${s.name}… ${Math.round(k * 100)}%`); });
        download(blob, `${fileBase(s)}.${ext}`);
        status(`Saved ${fileBase(s)}.${ext} (${(blob.size / 1e6).toFixed(1)} MB)` + (audio === 'opus' ? ' with Opus audio, which Instagram may not accept' : ''));
    });
    // With a folder picker everything lands in one place without a prompt per file.
    async function pickFolder() {
        if (!window.showDirectoryPicker) return null;
        try { return await showDirectoryPicker({ mode: 'readwrite' }); } catch { return undefined; }
    }
    function saver(dir) {
        return async (blob, name, sub) => {
            if (!dir) return download(blob, name);
            const d = sub ? await dir.getDirectoryHandle(sub, { create: true }) : dir;
            const fh = await d.getFileHandle(name, { create: true }), w = await fh.createWritable();
            await w.write(blob); await w.close();
        };
    }
    // Renders at another size, then puts the preview back the way it was.
    async function atSize(h, task) {
        const prev = R.H;
        if (h !== prev) setFormat(h);
        try { return await task(); } finally { if (R.H !== prev) { setFormat(prev); $('format').value = String(prev); } }
    }
    const opusNote = (a) => a === 'opus' ? ' (Opus audio: Instagram may not accept it)' : '';

    $('all').onclick = () => run(async () => {
        const dir = await pickFolder(); if (dir === undefined) return;
        const save = saver(dir), L = Slides.list;
        for (let i = 0; i < L.length; i++) {
            const s = L[i];
            await save(await pngBlob(s), fileBase(s) + '.png');
            const { blob, ext } = await videoBlob(s, (k) => { $('prog').value = (i + k) / L.length; status(`Rendering ${i + 1}/${L.length}: ${s.name}… ${Math.round(k * 100)}%`); });
            await save(blob, `${fileBase(s)}.${ext}`);
        }
        status(`Saved ${L.length} PNGs and ${L.length} videos.`);
    });

    // ---- Instagram ----
    // Reel: the whole deck as one video, which Instagram caps at 3 minutes.
    // Stories: one video per slide. Post: one video per slide for a carousel,
    // at the chosen feed size. Each uses the Sound and names settings.
    const REEL_MAX = CFG.reelLimit, deckLength = Slides.list.reduce((a, s) => a + s.dur, 0);
    const clockText = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;
    const limit = `${Math.floor(REEL_MAX / 60)}:${String(REEL_MAX % 60).padStart(2, '0')}`;
    $('reelLen').textContent = `${clockText(deckLength)}` + (deckLength > REEL_MAX ? ` — over the ${limit} Reel limit` : ` · under the ${limit} limit`);

    async function makeReel(save, sub, of = [0, 1]) {
        return atSize(CFG.formats.reel, async () => {
            const name = `${D.year}-reel-${R.W}x${R.H}`;
            // Instagram recompresses anyway; a lower rate keeps a 3-minute file in memory.
            const { blob, ext, audio } = await videoBlob(Slides.list, (k, s) => { $('prog').value = of[0] + k * of[1]; status(`Reel: ${s.name}… ${Math.round(k * 100)}%`); }, 10e6);
            await save(blob, `${name}.${ext}`, sub);
            return `Reel ${clockText(deckLength)}, ${(blob.size / 1e6).toFixed(0)} MB` + opusNote(audio);
        });
    }
    async function makeEach(h, label, save, sub, of = [0, 1]) {
        return atSize(h, async () => {
            const L = Slides.list; let opus = false;
            for (let i = 0; i < L.length; i++) {
                const s = L[i];
                const { blob, ext, audio } = await videoBlob(s, (k) => { $('prog').value = of[0] + (i + k) / L.length * of[1]; status(`${label} ${i + 1}/${L.length}: ${s.name}… ${Math.round(k * 100)}%`); }, 14e6, CFG.hold?.[s.id]);
                opus ||= audio === 'opus';
                await save(blob, `${fileBase(s)}.${ext}`, sub);
            }
            return `${L.length} ${label.toLowerCase()} videos` + opusNote(opus ? 'opus' : null);
        });
    }
    const postSize = () => Number($('postSize').value);
    $('reel').onclick = () => run(async () => status('Saved ' + await makeReel(saver(null))));
    $('stories').onclick = () => run(async () => {
        const dir = await pickFolder(); if (dir === undefined) return;
        status('Saved ' + await makeEach(CFG.formats.stories, 'Story', saver(dir)));
    });
    $('post').onclick = () => run(async () => {
        const dir = await pickFolder(); if (dir === undefined) return;
        status('Saved ' + await makeEach(postSize(), 'Post', saver(dir)));
    });
    // Everything for the day: reel/, stories/, post/, and the title still for the
    // Highlight cover, in one folder.
    $('everything').onclick = () => run(async () => {
        const dir = await pickFolder(); if (dir === undefined) return;
        const save = saver(dir), done = [];
        done.push(await makeReel(save, 'reel', [0, 1 / 3]));
        done.push(await makeEach(CFG.formats.stories, 'Story', save, 'stories', [1 / 3, 1 / 3]));
        done.push(await makeEach(postSize(), 'Post', save, 'post', [2 / 3, 1 / 3]));
        await atSize(CFG.formats.stories, async () => save(await pngBlob(Slides.list[0]), `${D.year}-highlight-cover.png`));
        status('Saved ' + done.join(' · ') + ' · Highlight cover');
    });

    window.__wrapped = { go, state, render, videoBlob, pngBlob, ctx };
})();
