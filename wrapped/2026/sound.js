// Sound for the deck: each slide lists timed events (sound(ctx) on the slide),
// and this renders them offline, so the preview and the exported video hear
// exactly the same thing in sync with the frames.
//
// Everything is in G major. An event names its pitch as a chord tone (c: steps
// along G–B–D, so random notes still form the chord) or a scale degree (n:
// steps along the G major scale, for runs), or as a frequency (f). Step 0 is G4.
'use strict';

const Sound = (() => {
    const SR = 48000, G4 = 392.0;
    const steps = (list) => (i) => G4 * Math.pow(2, (12 * Math.floor(i / list.length) + list[((i % list.length) + list.length) % list.length]) / 12);
    const dia = steps([0, 2, 4, 5, 7, 9, 11]), tri = steps([0, 4, 7]);
    const pitch = (e) => e.f ?? (e.c !== undefined ? tri(e.c) : dia(e.n ?? 0));

    // A low open fifth when each slide opens. Across the parts of the year the
    // roots walk I–IV–V–vi and home again.
    const ACT_ROOT = { year: 196.0, music: 130.81, seats: 146.83, people: 164.81, feats: 196.0 };
    const ACT_OF = {
        title: 'year', pieces: 'year', days: 'year', gaps: 'year', summer: 'year', clock: 'year',
        composers: 'music', works: 'music', seat: 'seats', viola: 'seats', house: 'seats',
        network: 'people', 'new-people': 'people', 'long-tail': 'people',
        cycles: 'feats', haydn: 'feats', 'haydn-circle': 'feats', boccherini: 'feats', 'boccherini-circle': 'feats', outro: 'year',
    };

    // Seeded noise, so the same slide always renders the same audio.
    function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

    // Karplus–Strong: one period fed back through a delay and a two-tap average,
    // which is very nearly a plucked string. The period starts as a string pulled
    // aside near one end, not the usual burst of noise: noise puts more energy in
    // the overtones than the note, and it sounds tinny rather than pizzicato.
    const plucks = new Map();
    function pluckData(f) {
        const key = Math.round(f * 10);
        if (plucks.has(key)) return plucks.get(key);
        const len = Math.round(SR * 1.6), N = Math.max(2, Math.round(SR / f)), y = new Float32Array(len), r = rng(Math.round(f * 1000));
        let mean = 0;
        for (let i = 0; i < N; i++) { const u = i / N; y[i] = (u < 0.22 ? u / 0.22 : (1 - u) / 0.78) + 0.15 * r(); mean += y[i] / N; }
        for (let i = 0; i < N; i++) y[i] -= mean;
        const decay = 0.994 - 0.004 * Math.min(1, f / 1200);
        for (let i = N + 1; i < len; i++) y[i] = decay * 0.5 * (y[i - N] + y[i - N - 1]);
        for (let i = 0; i < 64; i++) y[len - 1 - i] *= i / 64;
        plucks.set(key, y);
        return y;
    }

    function out(ac, g, pan) {
        const gain = ac.createGain(), p = ac.createStereoPanner();
        gain.gain.value = g; p.pan.value = Math.max(-1, Math.min(1, pan ?? 0));
        gain.connect(p);
        return { gain, p };
    }

    const voices = {
        pluck(ac, bus, e) {
            const f = pitch(e), data = pluckData(f);
            const buf = ac.createBuffer(1, data.length, SR); buf.copyToChannel(data, 0);
            const src = ac.createBufferSource(); src.buffer = buf;
            const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 6); lp.Q.value = 0.5;
            const o = out(ac, (e.g ?? 0.3) * 0.6, e.pan); src.connect(lp); lp.connect(o.gain); o.p.connect(bus);
            src.start(e.t);
        },
        chime(ac, bus, e) {
            const f = pitch(e), d = e.dur ?? 1.6, o = out(ac, 1, e.pan); o.p.connect(bus);
            for (const [m, a] of [[1, 1], [2, 0.35], [3.01, 0.12]]) {
                const osc = ac.createOscillator(), g = ac.createGain();
                osc.frequency.value = f * m;
                g.gain.setValueAtTime(0, e.t); g.gain.linearRampToValueAtTime((e.g ?? 0.15) * a, e.t + 0.006);
                g.gain.exponentialRampToValueAtTime(0.0001, e.t + d / m);
                osc.connect(g); g.connect(o.gain); osc.start(e.t); osc.stop(e.t + d + 0.05);
            }
        },
        // Two detuned saws through a soft low-pass, with a slow bow-like swell.
        swell(ac, bus, e) {
            const f = pitch(e), d = e.dur ?? 2.5, g0 = e.g ?? 0.06;
            const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
            lp.frequency.setValueAtTime(e.from ?? 500, e.t); lp.frequency.linearRampToValueAtTime(e.to ?? 1400, e.t + d * 0.6);
            const env = ac.createGain(); env.gain.setValueAtTime(0, e.t);
            env.gain.linearRampToValueAtTime(g0, e.t + d * 0.4); env.gain.linearRampToValueAtTime(0, e.t + d);
            const o = out(ac, 1, e.pan); lp.connect(env); env.connect(o.gain); o.p.connect(bus);
            const vib = ac.createOscillator(), vg = ac.createGain(); vib.frequency.value = 5.2; vg.gain.value = 7;
            vib.connect(vg); vib.start(e.t); vib.stop(e.t + d);
            for (const det of [-6, 6]) {
                const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f; osc.detune.value = det;
                vg.connect(osc.detune); osc.connect(lp); osc.start(e.t); osc.stop(e.t + d + 0.05);
            }
        },
        whoosh(ac, bus, e) {
            const d = e.dur ?? 1.2, len = Math.round(SR * d), buf = ac.createBuffer(1, len, SR), r = rng(7), ch = buf.getChannelData(0);
            for (let i = 0; i < len; i++) ch[i] = r();
            const src = ac.createBufferSource(); src.buffer = buf;
            const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
            bp.frequency.setValueAtTime(e.from ?? 300, e.t); bp.frequency.exponentialRampToValueAtTime(e.to ?? 2400, e.t + d);
            const env = ac.createGain(); env.gain.setValueAtTime(0, e.t);
            env.gain.linearRampToValueAtTime(e.g ?? 0.12, e.t + d * 0.6); env.gain.linearRampToValueAtTime(0, e.t + d);
            src.connect(bp); bp.connect(env); env.connect(bus); src.start(e.t);
        },
    };

    // A small room: decaying stereo noise as the impulse response.
    function room(ac) {
        const len = Math.round(SR * 2.2), ir = ac.createBuffer(2, len, SR);
        for (let c = 0; c < 2; c++) { const r = rng(11 + c), d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = r() * Math.pow(1 - i / len, 3.2); }
        const conv = ac.createConvolver(); conv.buffer = ir;
        return conv;
    }

    // Dense runs of events (hundreds of dots landing) keep one note per window
    // per lane, so they sparkle instead of rattle.
    function thin(events, gap) {
        const last = new Map(), keep = [];
        for (const e of [...events].sort((a, b) => a.t - b.t)) {
            const lane = e.lane ?? 0;
            if (e.t - (last.get(lane) ?? -9) < gap) continue;
            last.set(lane, e.t); keep.push(e);
        }
        return keep;
    }

    function eventsFor(slide, ctx) {
        const pace = slide.pace ?? 1;
        const own = (slide.sound?.(ctx) ?? []).map(e => ({ ...e, t: e.t / pace, dur: e.dur && e.dur / pace }));
        const root = ACT_ROOT[ACT_OF[slide.id] ?? 'year'];
        const bed = slide.quotes ? [] : [{ kind: 'swell', t: 0.02, f: root, dur: 2.6, g: 0.035 }, { kind: 'swell', t: 0.02, f: root * 1.5, dur: 2.6, g: 0.025 }];
        return [...bed, ...own]
            .filter(e => e.t >= 0 && e.t < slide.dur);
    }

    const cache = new Map();
    async function render(slide, ctx) {
        const key = slide.id;
        if (cache.has(key)) return cache.get(key);
        const ac = new OfflineAudioContext(2, Math.ceil(slide.dur * SR), SR);
        const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
        const master = ac.createGain(); master.gain.value = 2.2;
        const dry = ac.createGain(), wet = ac.createGain(), rv = room(ac);
        dry.gain.value = 1; wet.gain.value = 0.28;
        dry.connect(comp); dry.connect(rv); rv.connect(wet); wet.connect(comp); comp.connect(master); master.connect(ac.destination);
        for (const e of eventsFor(slide, ctx)) voices[e.kind]?.(ac, dry, e);
        const p = ac.startRendering();
        cache.set(key, p);
        return p;
    }

    // Pizzicato, as a quartet would play it: the tune on top, the others under
    // it, each note a hair early or late and a touch louder or softer, so it
    // sounds played rather than sequenced. A grace note is a quick soft flick
    // just before its beat. Notes are [part, start, length, Hz], times in quarters.
    const PIZZ = { vn1: [0.42, -0.35], vn2: [0.13, -0.1], va: [0.13, 0.15], vc: [0.2, 0.4] };
    const wobble = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5; };
    function pizz(notes, t, q, soft = 1) {
        return notes.map(([part, at, len, f], i) => {
            const [g, pan] = PIZZ[part];
            return len
                ? { kind: 'pluck', t: t + at * q + 0.018 * wobble(i, 1), f, g: g * soft * (1 + 0.15 * wobble(i, 2)), pan }
                : { kind: 'pluck', t: t + at * q - 0.07, f, g: g * soft * 0.45, pan };
        });
    }
    // Quotes from real scores, each in its own file under the deck's quotes/:
    // { beat: seconds per quarter, soft: gain (default 1), notes }, where a
    // note of length 0 is a grace note.
    const quotes = {};
    const quote = (q, t) => pizz(q.notes, t, q.beat, q.soft ?? 1);

    return { render, thin, quote, quotes, SR };
})();
