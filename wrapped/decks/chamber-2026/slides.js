// The deck. Each slide is render(t, ctx): a pure function of seconds since
// the slide began, so preview, PNG and MP4 export all see the same frame.
//
// Layout: every slide is 1080 wide. Text and data stay inside the central
// 1080×1350 box (ctx.cb is its top), which is a 4:5 post as-is and sits
// inside a story's safe zone; a taller format only adds background.
'use strict';

const Slides = (() => {
    const { M } = Engine;
    const CFG = globalThis.WRAPPED_CONFIG;
    const C = {
        ink: '#1A0F2E', purple: '#2A1A47', pink: '#FF6B9D', gold: '#FFD166', cream: '#F5F1E8',
        cyan: '#4CC9F0', violet: '#B388FF', coral: '#FF8C42', mute: '#8F86A8',
    };
    // Fixed by entity: the top five composers keep these everywhere.
    const SERIES = [C.gold, C.pink, C.cyan, C.violet, C.coral];
    const PART = { V1: C.pink, V2: C.gold, VA: C.cyan, VA2: C.violet };
    // New to the log and returning: the same two on every slide, kept off
    // the part colours so pink only ever means 1st violin.
    const NEW = C.cream, OLD = C.violet;
    const BRAND = CFG.brand.toUpperCase();
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; // privacy-scan: ok
    const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const ACCENTS = { Dvorak: 'Dvořák', Faure: 'Fauré', Bartok: 'Bartók', Janacek: 'Janáček', Dohnanyi: 'Dohnányi', Myslivecek: 'Mysliveček' };

    const rgb = (hex, k = 1) => { const c = M.hex(hex); return [c[0] * k, c[1] * k, c[2] * k]; };
    const fmt = (n) => Math.round(n).toLocaleString('en-US');
    const pct = (x) => Math.round(x * 100) + '%';
    const composerName = (n) => ACCENTS[n] ?? n;
    // A work's seats as build_data's bitmask: V1 1, V2 2, VA 4, VA2 8.
    const allSeats = (s) => Boolean((s & 1) && (s & 2) && (s & 12));
    const prettyTitle = (t) => t.replace(/^(\d+)#(\d+)$/, 'Op. $1 No. $2').replace(/^(\d+)$/, 'Op. $1');
    const dateOf = (year, d) => new Date(year, 0, 1 + d);
    const isoOf = (year, d) => { const x = dateOf(year, d); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`; };
    const shortDate = (s) => { const [, m, d] = s.split('-').map(Number); return `${MON[m - 1]} ${d}`; };
    const clock = (h) => { const hh = Math.floor(h) % 24, mm = Math.round((h % 1) * 60); const ap = hh < 12 ? 'am' : 'pm'; return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${ap}`; };

    // ---------- text ----------
    // Scales every text and dot alpha, so a slide can fade a whole layer of labels at once.
    let FADE = 1;
    function T(g, s, x, y, o = {}) {
        if (!s) return;
        g.save();
        g.globalAlpha = (o.alpha ?? 1) * FADE;
        g.font = `${o.weight ?? 700} ${o.size ?? 40}px ${o.font ?? 'Manrope'}, "Helvetica Neue", system-ui, sans-serif`;
        g.fillStyle = o.color ?? C.cream;
        g.textAlign = o.align ?? 'center';
        g.textBaseline = o.base ?? 'alphabetic';
        if (o.spacing) g.letterSpacing = o.spacing + 'px';
        if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.blur ?? 28; }
        else { g.shadowColor = 'rgba(8,4,18,.7)'; g.shadowBlur = 14; }
        g.fillText(s, x, y + (o.rise ?? 0));
        g.restore();
    }
    // Fade-and-rise in from time a.
    const enter = (t, a, d = 0.6) => { const k = M.outCubic(M.seg(t, a, a + d)); return { alpha: k, rise: (1 - k) * 36 }; };
    function dot(g, x, y, r, color, alpha = 1) {
        g.save(); g.globalAlpha = alpha * FADE; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 14;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore();
    }
    // A soft dark pool behind text that a 3D scene can drift under.
    function scrim(g, x, y, rx, ry, a = 0.7) {
        g.save(); g.translate(x, y); g.scale(1, ry / rx);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        gr.addColorStop(0, `rgba(8,4,18,${a})`); gr.addColorStop(0.55, `rgba(8,4,18,${a * 0.75})`); gr.addColorStop(1, 'rgba(8,4,18,0)');
        g.fillStyle = gr; g.fillRect(-rx, -rx, 2 * rx, 2 * rx); g.restore();
    }
    function chrome(g, ctx, t, kicker, ka = 1, footer = true) {
        const cb = ctx.cb;
        if (kicker) scrim(g, 540, cb + 122, 420, 46, 0.4 * ka);
        const e = enter(t, 0.1);
        T(g, kicker, 540, cb + 132, { size: 30, weight: 800, spacing: 9, color: C.gold, ...e, alpha: e.alpha * ka });
        if (footer) T(g, `${ctx.D.year} · ${BRAND}`, 540, cb + 1305, { size: 24, weight: 600, font: 'Inter', spacing: 5, alpha: 0.55 });
    }

    // Labels pinned to marks in a crowded cluster: each is pushed out from the
    // cluster's centre along its own direction, nudged until no two overlap,
    // and tied back to its mark with a hairline.
    // Someone's initials as a small ring with the letters inside, like an avatar.
    const MONO_R = 29;
    function monogram(g, s, x, y, alpha = 1, r = MONO_R) {
        g.save(); g.globalAlpha = alpha * FADE;
        g.fillStyle = 'rgba(8,4,18,.5)'; g.strokeStyle = C.cream; g.lineWidth = 2.5;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
        const size = Math.round(r * (s.length > 2 ? 0.62 : 0.78));
        T(g, s, x + (s.length > 1 ? 1 : 0), y + size * 0.36, { size, weight: 800, spacing: s.length > 1 ? 1.5 : 0, alpha });
    }
    // Initials set right on the nodes they name. Nodes that crowd together are
    // eased apart just enough to read, around any fixed spots given (x, y, r);
    // a badge that had to move keeps a short line back to its node.
    function nodeBadges(g, items, fixed = []) {
        const gap = 2 * MONO_R + 6, b = items.map(it => ({ ...it, bx: it.x, by: it.y }));
        for (let pass = 0; pass < 60; pass++) {
            for (let i = 0; i < b.length; i++) {
                for (let j = i + 1; j < b.length; j++) {
                    let dx = b[j].bx - b[i].bx, dy = b[j].by - b[i].by, d = Math.hypot(dx, dy);
                    if (d >= gap) continue;
                    if (d < 0.01) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
                    const push = (gap - d) / 2;
                    b[i].bx -= dx / d * push; b[i].by -= dy / d * push; b[j].bx += dx / d * push; b[j].by += dy / d * push;
                }
                for (const f of fixed) {
                    const dx = b[i].bx - f.x, dy = b[i].by - f.y, d = Math.hypot(dx, dy) || 1, need = MONO_R + f.r + 4;
                    if (d < need) { b[i].bx = f.x + dx / d * need; b[i].by = f.y + dy / d * need; }
                }
                b[i].bx = M.clamp(b[i].bx, 40, 1040);
            }
        }
        for (const it of b) {
            const d = Math.hypot(it.bx - it.x, it.by - it.y);
            if (d > MONO_R * 0.7) {
                g.save(); g.globalAlpha = it.alpha * 0.7 * FADE; g.strokeStyle = C.cream; g.lineWidth = 1.5;
                g.beginPath(); g.moveTo(it.x, it.y); g.lineTo(it.bx - (it.bx - it.x) / d * MONO_R, it.by - (it.by - it.y) / d * MONO_R); g.stroke(); g.restore();
                dot(g, it.x, it.y, 4, C.cream, it.alpha);
            }
            monogram(g, it.text, it.bx, it.by, it.alpha);
        }
    }
    function callouts(g, items, cx, badges = false) {
        // Callouts hold text up to this wide; a badge needs only its ring.
        const W = badges ? 2 * MONO_R : 150;
        for (const left of [true, false]) {
            const side = items.filter(it => (it.x < cx) === left).sort((a, b) => a.y - b.y);
            let prev = -Infinity;
            for (const it of side) {
                const ly = Math.max(it.y, prev + (badges ? 66 : 40)); prev = ly;
                const lx = left ? 70 : 1010, ex = left ? Math.min(it.x - 30, 70 + W) : Math.max(it.x + 30, 1010 - W);
                const ty = badges ? ly : ly - 8;
                g.save(); g.globalAlpha = it.alpha * 0.75 * FADE; g.strokeStyle = C.cream; g.lineWidth = 1.5;
                g.beginPath(); g.moveTo(it.x, it.y); g.lineTo(ex, ty); g.lineTo(left ? lx + W + 6 : lx - W - 6, ty); g.stroke(); g.restore();
                dot(g, it.x, it.y, 5, C.cream, it.alpha);
                if (badges) monogram(g, it.text, left ? lx + MONO_R : lx - MONO_R, ly, it.alpha);
                else T(g, it.text, lx, ly, { size: it.size ?? 26, weight: 700, font: 'Inter', align: left ? 'left' : 'right', alpha: it.alpha });
            }
        }
    }

    // Pushes a sprite with defaults; shape 0 glow, 1 disc, 2 ring arc, 3 sphere.
    function sp(b, x, y, z, size, col, k = 1, shape = 1, arc = 1, core = 0.5, xs = 1) {
        b.push(x, y, z, size, col[0], col[1], col[2], k, shape, arc, core, xs);
    }

    // Background candidates; ?bg= overrides the config while choosing. Silk is the original.
    const BGS = {
        silk: {
            deep: { c0: [0.03, 0.015, 0.07], c1: [0.13, 0.05, 0.24], c2: [0.55, 0.12, 0.32] },
            dusk: { c0: [0.05, 0.02, 0.09], c1: [0.22, 0.07, 0.22], c2: [0.75, 0.35, 0.12] },
            sea: { c0: [0.01, 0.03, 0.08], c1: [0.05, 0.12, 0.24], c2: [0.15, 0.45, 0.6] },
            night: { c0: [0.01, 0.01, 0.03], c1: [0.06, 0.03, 0.12], c2: [0.3, 0.12, 0.45] },
            teal: { c0: [0.01, 0.04, 0.05], c1: [0.03, 0.13, 0.15], c2: [0.08, 0.45, 0.45] },
        },
        aurora: {
            deep: { c0: [0.06, 0.01, 0.08], c1: [0.32, 0.04, 0.24], c2: [0.95, 0.38, 0.08] },
            teal: { c0: [0.01, 0.05, 0.06], c1: [0.02, 0.24, 0.24], c2: [0.30, 0.70, 0.25] },
            sea: { c0: [0.01, 0.02, 0.09], c1: [0.06, 0.14, 0.45], c2: [0.50, 0.28, 0.90] },
            dusk: { c0: [0.08, 0.01, 0.05], c1: [0.42, 0.08, 0.20], c2: [1.00, 0.42, 0.30] },
            night: { c0: [0.01, 0.01, 0.06], c1: [0.04, 0.06, 0.24], c2: [0.85, 0.58, 0.12] },
        },
        bright: {
            deep: { c0: [0.20, 0.03, 0.20], c1: [0.62, 0.08, 0.42], c2: [1.00, 0.52, 0.10] },
            teal: { c0: [0.02, 0.14, 0.15], c1: [0.04, 0.42, 0.40], c2: [0.45, 0.85, 0.30] },
            sea: { c0: [0.04, 0.06, 0.24], c1: [0.12, 0.26, 0.75], c2: [0.62, 0.38, 1.00] },
            dusk: { c0: [0.22, 0.04, 0.12], c1: [0.70, 0.16, 0.30], c2: [1.00, 0.55, 0.35] },
            night: { c0: [0.02, 0.03, 0.14], c1: [0.08, 0.12, 0.42], c2: [0.95, 0.68, 0.15] },
        },
    };
    const SHAPE = { silk: {}, aurora: { warp: 0.3, scale: 0.6, sheen: 0, glow: 1.8 }, bright: { warp: 0.3, scale: 0.6, sheen: 0, glow: 2.2 } };
    const STYLE = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('bg')) || CFG.background;
    const BG = Object.fromEntries(Object.entries(BGS[STYLE] ?? BGS.silk).map(([k, v]) => [k, { ...v, ...SHAPE[STYLE] }]));
    // Each part of the year has its own background, so a swipe into the next
    // part reads as a new chapter.
    const ACT = { year: 'deep', music: 'teal', seats: 'sea', people: 'dusk', feats: 'night' };
    // ctx.bgClock lets a slide that plays another slide keep its own background moving.
    const begin = (ctx, t, bg, energy = 1) => ctx.R.begin({ time: (ctx.bgClock ?? t) + ctx.seed, ...BG[bg], energy });

    // Seconds into the slide → day of the year, for slides that replay it.
    const replay = (t, a, b) => 366 * M.seg(t, a, b);
    function monthTicker(g, ctx, day, y, alpha) {
        const d = dateOf(ctx.D.year, Math.min(364, Math.floor(day)));
        T(g, MONTH[d.getMonth()].toUpperCase(), 540, y, { size: 26, weight: 700, font: 'Inter', spacing: 8, alpha: alpha * 0.7 });
    }

    // ===================================================================
    const list = [];

    // ─ Title: the year, settling; four strings get plucked. The first frame is the
    // cover in Photos, the Instagram picker and the profile grid, so it already reads
    // "2026" — opening on a swarm made the 2026 post's tile pink static.
    list.push({
        id: 'title', name: 'Title', dur: 7, still: 6.5,
        init(ctx) {
            const R = ctx.R, glyph = sampleText(String(ctx.D.year), 380, 2);
            const extra = 7000, n = glyph.length / 2 + extra;
            const from = new Float32Array(n * 3), to = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                const u = M.hash(i * 3.1), v = M.hash(i * 7.7), w = M.hash(i * 1.9);
                const th = u * Math.PI * 2, ph = Math.acos(2 * v - 1), r = 220 + 520 * w;
                from.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 1.4, r * Math.sin(ph) * Math.sin(th) * .3], i * 3);
                if (i < glyph.length / 2) to.set([glyph[i * 2], glyph[i * 2 + 1], 0], i * 3);
                else { const a = M.hash(i * 5.3) * Math.PI * 2, rr = 470 + 60 * Math.pow(M.hash(i * 9.1), 2); to.set([Math.cos(a) * rr, Math.sin(a) * rr * 0.98, 0], i * 3); }
            }
            ctx.cache.title = R.particles(from, to);
            this.strings = R.batch('seg', 4 * 120);
            this.glows = R.batch('sprite', 16);
        },
        // A swell under the settling year; the four strings are plucked top to bottom,
        // on the violin's open strings, as they're drawn.
        sound() {
            return [{ kind: 'swell', t: 0.1, f: 196, dur: 3.6, g: 0.05, from: 300, to: 2400 }, { kind: 'swell', t: 0.1, f: 293.66, dur: 3.6, g: 0.04, from: 300, to: 2400 },
                ...[659.26, 440, 293.66, 196].map((f, s) => ({ kind: 'pluck', t: 1.5 + s * 0.22, f, g: 0.55, pan: 0.3 - s * 0.2 })),
                { kind: 'chime', t: 2.6, c: 3, g: 0.06, dur: 2.4 }];
        },
        render(t, ctx) {
            const { R, cb } = ctx, g = R.g;
            begin(ctx, t, ACT.year, 0.9 + 0.3 * M.seg(t, 0.5, 2.5));
            const cy = cb + 560;
            this.glows.reset();
            for (let i = 0; i < 6; i++) {
                const a = t * 0.15 + i * 1.05;
                sp(this.glows, 540 + Math.cos(a) * 380, cy + Math.sin(a * 1.3) * 520, 0, 520, rgb(i % 2 ? C.pink : C.violet, 0.10), 1, 0);
            }
            R.draw(this.glows, R.camera2D());
            R.drawParticles(ctx.cache.title, R.camera2D(540, cy), {
                k: 0.9 + 0.1 * M.outCubic(M.seg(t, 0, 2.2)), time: t, size: 3.2, turb: 300,
                c0: rgb(C.cream, 0.5), c1: rgb(C.pink, 0.9),
            });
            // Four strings, V1 V2 VA VC, plucked in turn as the year lands.
            this.strings.reset();
            const cols = [C.pink, C.gold, C.cyan, C.violet];
            for (let s = 0; s < 4; s++) {
                const y0 = cb + 975 + s * 30, t0 = 1.5 + s * 0.22, age = t - t0;
                const amp = age > 0 ? 22 * Math.exp(-age * 1.1) * Math.cos(age * (26 + s * 5)) : 0;
                const on = M.seg(t, 0.5 + s * 0.12, 1.3 + s * 0.12);
                const segs = 120, x0 = 90, x1 = 990;
                for (let i = 0; i < segs; i++) {
                    const u0 = i / segs, u1 = (i + 1) / segs;
                    if (u1 > on) break;
                    const y = (u) => y0 + amp * Math.sin(Math.PI * u) * Math.sin(Math.PI * u * (1 + s % 2));
                    this.strings.push(M.mix(x0, x1, u0), y(u0), 0, 3 + s * 0.6, M.mix(x0, x1, u1), y(u1), 0, 0, ...rgb(cols[s], 1.4 + (age > 0 ? 2.5 * Math.exp(-age * 2) : 0)), 1);
                }
            }
            R.draw(this.strings, R.camera2D());
            chrome(g, ctx, t + 1, CFG.title.toUpperCase());
            const T0 = ctx.D.totals;
            T(g, `${fmt(T0.pieces)} pieces · ${T0.days} days · ${T0.people} musicians`, 540, cb + 1180,
                { size: 34, weight: 500, font: 'Inter', ...enter(t, 2.6), alpha: 0.8 * M.seg(t, 2.6, 3.2) });
            R.end({ time: t, bloom: 1.1 });
        },
    });

    // ─ Pieces: a sunflower, one seed per piece, sown in the order played.
    list.push({
        id: 'pieces', name: 'Pieces', dur: 9, still: 8.6,
        init(ctx) { this.b = ctx.R.batch('sprite', ctx.D.pieces.length + 4); },
        // A sparkle of plucks as the seeds are sown, each composer on its own chord
        // tone; a chime when the year-on-year number arrives.
        sound(ctx) {
            const a0 = 0.8, a1 = 6.6, tone = [0, 1, 2, 3, -1];
            const ev = ctx.D.pieces.map((p, i) => ({ kind: 'pluck', t: a0 + (a1 - a0) * (p.d + p.h / 24) / 366, c: p.c < 5 ? tone[p.c] : 4 + Math.floor(M.hash(i * 1.7) * 2), g: 0.13, pan: M.hash(i * 3.1) * 1.2 - 0.6 }));
            return [...Sound.thin(ev, 0.06), { kind: 'chime', t: a1 + 0.3, c: 3, g: 0.06, dur: 2 }];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.year);
            const cx = 540, cy = cb + 690, c = 352 / Math.sqrt(D.pieces.length), rot = t * 0.05;
            const a0 = 0.8, a1 = 6.6;
            this.b.reset();
            let shown = 0, day = 0;
            D.pieces.forEach((p, i) => {
                const ti = a0 + (a1 - a0) * (p.d + p.h / 24) / 366, age = t - ti;
                if (age < 0) return;
                shown++; day = p.d;
                const r = c * Math.sqrt(i + 0.5), th = i * 2.39996 + rot;
                const sc = M.outBack(M.seg(age, 0, 0.45)), flash = 1 + 2 * Math.exp(-age * 5);
                const col = p.c < 5 ? SERIES[p.c] : C.mute;
                sp(this.b, cx + r * Math.cos(th), cy + r * Math.sin(th), 0, c * 0.62 * sc, rgb(col, 0.62 * flash), 1, 1, 1, 0.15);
            });
            sp(this.b, cx, cy, 0, 420, rgb(C.pink, 0.12 * M.seg(t, 1, 5)), 1, 0);
            R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'PIECES PLAYED');
            T(g, fmt(shown), 540, cb + 290, { size: 150, weight: 800, glow: 'rgba(255,107,157,.6)', ...enter(t, 0.3) });
            if (t < a1 + 0.3) monthTicker(g, ctx, day, cb + 345, M.seg(t, 0.8, 1.2));
            else T(g, `up ${pct(D.totals.pieces / D.prevYearPieces - 1)} from ${fmt(D.prevYearPieces)} in ${D.year - 1}`, 540, cb + 345,
                { size: 32, weight: 600, font: 'Inter', ...enter(t, a1 + 0.3), alpha: 0.85 * M.seg(t, a1 + 0.3, a1 + 0.9) });
            legend(g, ctx, t, cb + 1110, D.composers.slice(0, 5).map((c, i) => [composerName(c.name), SERIES[i]]).concat([['others', C.mute]]));
            T(g, `+ ${D.totals.partials} partial pieces · ${D.totals.movements} movements`, 540, cb + 1210,
                { size: 28, weight: 500, font: 'Inter', ...enter(t, a1 + 0.8), alpha: 0.6 * M.seg(t, a1 + 0.8, a1 + 1.4) });
            R.end({ time: t });
        },
    });

    function legend(g, ctx, t, y, items, maxW = 960) {
        g.save(); g.font = '600 26px Inter, "Helvetica Neue", system-ui, sans-serif';
        const widths = items.map(([n]) => g.measureText(n).width + 44);
        g.restore();
        // Two rows when one won't fit.
        const rows = [[]]; let w = 0;
        items.forEach((it, i) => { if (w + widths[i] > maxW) { rows.push([]); w = 0; } rows[rows.length - 1].push(i); w += widths[i]; });
        rows.forEach((row, r) => {
            const total = row.reduce((s, i) => s + widths[i], 0);
            let x = 540 - total / 2;
            row.forEach((i, k) => {
                const e = enter(t, 0.8 + (r * 3 + k) * 0.08);
                dot(g, x + 10, y + r * 46 - 9 + e.rise, 9, items[i][1], e.alpha);
                T(g, items[i][0], x + 28, y + r * 46, { size: 26, weight: 600, font: 'Inter', align: 'left', ...e });
                x += widths[i];
            });
        });
    }

    // ─ Days: fly over the year as a city whose towers are days.
    list.push({
        id: 'days', name: 'Days', dur: 10, still: 9.6,
        init(ctx) {
            this.b = ctx.R.batch('box', 380); this.b.fog = BG.night.c0;
            this.glow = ctx.R.batch('sprite', 380);
            const D = ctx.D, dow0 = new Date(D.year, 0, 1).getDay();
            this.cells = D.daily.map((n, d) => ({ n, d, x: (((d + dow0) % 7) - 3) * 0.5, z: (26 - Math.floor((d + dow0) / 7)) * 0.5 }));
            this.max = Math.max(...D.daily);
        },
        // A pluck per day with music, higher on bigger days; a swell as the camera
        // pulls back over the whole year, and a chime on the busiest day.
        sound() {
            const a0 = 0.6, a1 = 7.6;
            const ev = this.cells.filter(c => c.n).map(c => ({ kind: 'pluck', t: a0 + (a1 - a0) * c.d / 366, c: Math.min(5, Math.floor(c.n / 3)) - 1, g: 0.1 + 0.15 * c.n / this.max, pan: c.x / 3 }));
            return [...Sound.thin(ev, 0.05), { kind: 'swell', t: a1 - 0.2, f: 196, dur: 2.4, g: 0.04, from: 400, to: 1600 }, { kind: 'swell', t: a1 - 0.2, f: 293.66, dur: 2.4, g: 0.03, from: 400, to: 1600 },
                { kind: 'pluck', t: a1 + 0.6, c: 1, g: 0.2 }, { kind: 'chime', t: a1 + 1.6, c: 4, g: 0.07, dur: 2 }];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.year, 0.7);
            const a0 = 0.6, a1 = 7.6, day = replay(t, a0, a1);
            const zD = (26 - (day + 3) / 7) * 0.5;
            const follow = { eye: [4.6, 4.4, zD + 7.5], at: [0, 0.4, zD - 2.2] };
            // Far enough back that the whole year fits between the number and the notes below it.
            const over = { eye: [12.2, 33.8, 36.5], at: [0, -1.5, -3] };
            const k = M.inOutCubic(M.seg(t, a1 - 0.2, a1 + 1.8));
            const eye = follow.eye.map((v, i) => M.mix(v, over.eye[i], k)), at = follow.at.map((v, i) => M.mix(v, over.at[i], k));
            const cam = R.camera3D(eye, at, 0.95);
            // Close up, full brightness and bloom merge the towers into one glow; they come
            // back up as the camera pulls out over the whole year.
            const lum = M.mix(0.62, 1, k);
            this.b.reset(); this.glow.reset();
            let days = 0;
            for (const c of this.cells) {
                const tc = a0 + (a1 - a0) * c.d / 366, age = t - tc;
                if (age < 0) { this.b.push(c.x, c.z, 0.02, 0, ...rgb(C.purple, 0.5), 0, 0.42, 0.42); continue; }
                if (c.n) days++;
                const grow = M.outBack(M.seg(age, 0, 0.5), 1.2), q = c.n / this.max;
                const h = c.n ? (0.12 + c.n * 0.15) * grow : 0.03;
                const col = c.n ? rgb(C.gold, lum * (1.1 + 1.1 * Math.sqrt(q))) : rgb(C.purple, 0.8);
                this.b.push(c.x, c.z, h, 0, ...col, c.n ? 0.12 + 0.45 * q : 0, 0.42, 0.42);
                if (c.n && age < 1.2) sp(this.glow, c.x, h + 0.1, c.z, 0.3, rgb(C.gold, 0.8 * Math.exp(-age * 4)), 1, 0);
            }
            R.draw(this.b, cam, { additive: false, depth: true });
            R.draw(this.glow, cam);

            chrome(g, ctx, t, 'DAYS WITH MUSIC');
            T(g, String(days), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(255,209,102,.6)', ...enter(t, 0.3) });
            if (t < a1) monthTicker(g, ctx, day, cb + 355, M.seg(t, 0.6, 1));
            else T(g, `out of 365`, 540, cb + 355, { size: 32, weight: 600, font: 'Inter', ...enter(t, a1), alpha: 0.8 * M.seg(t, a1, a1 + 0.6) });
            // Pin the busiest day once the camera has pulled back.
            const big = this.cells.reduce((a, c) => (c.n > a.n ? c : a));
            const p = R.project(cam, [big.x, (0.12 + big.n * 0.15) + 0.2, big.z]);
            const e = enter(t, a1 + 1.6);
            if (p[2] > 0) {
                dot(g, p[0], p[1] + 6, 7, C.cream, e.alpha);
                T(g, `${shortDate(D.busiestDay.date)} · ${D.busiestDay.n} pieces`, p[0], p[1] - 22, { size: 30, weight: 700, font: 'Inter', ...e });
            }
            const e2 = enter(t, a1 + 0.6);
            dot(g, 990, cb + 1185, 10, C.gold, e2.alpha);
            T(g, `Busiest week: ${D.bestWeek.n} pieces from ${shortDate(D.bestWeek.start)}`, 966, cb + 1195, { size: 32, weight: 600, font: 'Inter', align: 'right', ...e2 });
            R.end({ time: t, bloom: M.mix(0.35, 0.9, k) });
        },
    });

    // ─ Days off between sessions: each gap drops into its column as the year replays.
    list.push({
        id: 'gaps', name: 'Days off', dur: 9, still: 8.6,
        init(ctx) {
            const D = ctx.D, played = D.daily.map((n, d) => n ? d : -1).filter(d => d >= 0);
            const gaps = played.slice(1).map((d, i) => ({ off: d - played[i] - 1, from: played[i], d }));
            this.cols = Math.max(...gaps.map(x => x.off)) + 1;
            this.total = new Array(this.cols).fill(0);
            this.dots = gaps.map((x, i) => ({ ...x, k: this.total[x.off]++, i }));
            const longest = gaps.reduce((a, x) => (x.off > a.off ? x : a));
            this.longest = { off: longest.off, start: isoOf(D.year, longest.from + 1), end: isoOf(D.year, longest.d - 1) };
            const later = gaps.filter(x => x.from > longest.from);
            this.after = later.length ? Math.max(...later.map(x => x.off)) : null;
        },
        // Each gap lands as a note: the next day high, longer breaks lower.
        sound() {
            const a0 = 0.6, a1 = 5.6;
            return Sound.thin(this.dots.map(d => ({ kind: 'pluck', t: a0 + (a1 - a0) * d.d / 366 + 0.7, c: Math.max(-4, 3 - d.off), g: d.off ? 0.32 : 0.22, pan: -0.6 + 1.2 * d.off / this.cols, lane: Math.min(d.off, 3) })), 0.07);
        },
        render(t, ctx) {
            const { R, cb } = ctx, g = R.g;
            begin(ctx, t, ACT.year, 0.7);
            const a0 = 0.6, a1 = 5.6, day = replay(t, a0, a1);
            const base = cb + 1040, per = 4, gap = 16, pitch = 900 / this.cols;
            const cx = (c) => 90 + (c + 0.5) * pitch;
            // Flat dots on the text layer: packed this densely, sprites bloom into one white bar.
            const landed = new Array(this.cols).fill(0);
            for (const d of this.dots) {
                const start = a0 + (a1 - a0) * d.d / 366, k = M.seg(t, start, start + 0.7);
                if (k <= 0) continue;
                const tx = cx(d.off) + ((d.k % per) - (per - 1) / 2) * gap, ty = base - Math.floor(d.k / per) * gap;
                const y = M.mix(cb + 340, ty, k * k);
                if (k >= 1) landed[d.off]++;
                const col = d.off === 0 ? C.gold : C.coral;
                dot(g, tx, y, 5 + 3 * Math.exp(-(t - start - 0.7) * 6) * (k >= 1), col, M.seg(k, 0, 0.3));
            }
            chrome(g, ctx, t, 'DAYS OFF');
            T(g, `${this.total[0]} times, I played`, 540, cb + 225, { size: 60, weight: 800, ...enter(t, 0.2) });
            T(g, 'again the next day.', 540, cb + 295, { size: 60, weight: 800, color: C.gold, ...enter(t, 0.35) });
            if (t < a1 + 0.4) monthTicker(g, ctx, day, cb + 350, M.seg(t, 0.6, 1) * (1 - M.seg(t, a1, a1 + 0.4)));
            const show = M.seg(t, 0.6, 1);
            for (let c = 0; c < this.cols; c++) {
                T(g, String(c), cx(c), base + 44, { size: 26, weight: 600, font: 'Inter', alpha: 0.7 * show });
                if (!landed[c]) continue;
                const top = base - Math.ceil(landed[c] / per) * gap - 4;
                T(g, fmt(landed[c]), cx(c), top, { size: c === 0 ? 44 : 26, weight: 800, font: c === 0 ? 'Manrope' : 'Inter', alpha: show });
            }
            T(g, 'days off between sessions', 540, base + 86, { size: 26, weight: 500, font: 'Inter', alpha: 0.65 * show });
            const L = this.longest, e = enter(t, a1 + 0.3), e2 = enter(t, a1 + 0.7);
            T(g, `Longest break: ${L.off} days, ${shortDate(L.start)} – ${shortDate(L.end)}`, 540, cb + 1190, { size: 30, weight: 600, font: 'Inter', ...e });
            if (this.after !== null) {
                const most = this.after === 7 ? 'a week' : `${this.after} days`;
                T(g, `After that, never more than ${most} off`, 540, cb + 1240, { size: 30, weight: 600, font: 'Inter', ...e2, alpha: 0.8 * e2.alpha });
            }
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ The biggest day, on a 24-hour dial.
    list.push({
        id: 'day', name: 'Biggest day', dur: 8, still: 7.6,
        init(ctx) { this.b = ctx.R.batch('sprite', 64); this.s = ctx.R.batch('seg', 64); },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, B = D.busiestDay;
            begin(ctx, t, 'dusk', 0.8);
            const cx = 540, cy = cb + 700, Rr = 290, a0 = 0.6, a1 = 6.0;
            const H = 24 * M.inOutCubic(M.seg(t, a0, a1));
            const pos = (h, r = Rr) => { const a = h / 24 * Math.PI * 2; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
            this.b.reset(); this.s.reset();
            for (let h = 0; h < 24; h++) {
                const [x0, y0] = pos(h, Rr + 52), [x1, y1] = pos(h, Rr + (h % 6 ? 64 : 80));
                this.s.push(x0, y0, 0, h % 6 ? 2 : 4, x1, y1, 0, 0, ...rgb(C.cream, h <= H ? 0.9 : 0.3), 1);
            }
            // Elapsed day as a ring arc behind the pieces.
            const ring = (Rr + 20) / 0.96;
            sp(this.b, cx, cy, 0, ring, rgb(C.gold, 0.32), 1, 2, H / 24, 16 / ring);
            let shown = 0;
            B.works.forEach((w, i) => {
                const age = (H - w.h) * 0.25;
                if (H < w.h) return;
                shown++;
                const [x, y] = pos(w.h, Rr - 4 + (i % 2) * 0);
                const sc = M.outBack(M.seg(age, 0, 0.25));
                sp(this.b, x, y, 0, 30 * sc, rgb(C.gold, 0.85 + 2.5 * Math.exp(-age * 6)), 1, 3);
            });
            const [hx, hy] = pos(H, Rr + 40);
            this.s.push(cx, cy, 0, 4, hx, hy, 0, 0, ...rgb(C.cream, 1.6), 1);
            sp(this.b, hx, hy, 0, 60, rgb(C.cream, 1.2), 1, 0);
            sp(this.b, cx, cy, 0, 14, rgb(C.cream, 1.5), 1, 1);
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'MY BIGGEST DAY');
            const [, m, d] = B.date.split('-').map(Number);
            T(g, `${MONTH[m - 1]} ${d}`, 540, cb + 235, { size: 64, weight: 800, ...enter(t, 0.3) });
            T(g, String(shown), cx, cy + 40, { size: 140, weight: 800, glow: 'rgba(255,209,102,.6)', alpha: M.seg(t, 0.6, 1) });
            T(g, 'pieces', cx, cy + 92, { size: 34, weight: 600, font: 'Inter', alpha: 0.8 * M.seg(t, 0.6, 1) });
            for (const [h, label] of [[0, 'midnight'], [6, '6 am'], [12, 'noon'], [18, '6 pm']]) {
                const [x, y] = pos(h, Rr + 100);
                T(g, label, x, y + 10, { size: 24, weight: 600, font: 'Inter', alpha: 0.6 * M.seg(t, 0.4, 1) });
            }
            const one = B.composers.length === 1;
            T(g, one ? `All ${composerName(B.composers[0])}.` : B.composers.map(composerName).join(' · '), 540, cb + 1170, { size: 56, weight: 800, ...enter(t, a1 + 0.2) });
            T(g, `${clock(B.works[0].h)} to ${clock(B.works[B.works.length - 1].h)}`, 540, cb + 1225, { size: 30, weight: 500, font: 'Inter', ...enter(t, a1 + 0.5), alpha: 0.75 * M.seg(t, a1 + 0.5, a1 + 1) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ Composers: a solar system with Haydn as the sun. Once the year has
    // played, the orbits slow to a stop and each planet gets its name. Then
    // the top six leave orbit and land as the first points of Top composers'
    // bars, and that slide plays out from there.
    list.push({
        id: 'composers', name: 'Composers', dur: 15, still: 14.6,
        a0: 0.6, a1: 6.0, T0: 9.0, T1: 10.4, handoff: 0.45,
        init(ctx) {
            this.b = ctx.R.batch('sprite', 128); this.s = ctx.R.batch('seg', 52 * 72); this.f = ctx.R.batch('sprite', 24); this.lab = null;
            this.bars = list.find(sl => sl.id === 'top-composers'); this.bars.init(ctx);
        },
        // The field of view follows the frame height so the system, and room
        // for its names, is the same size in a post as in a story.
        cam(R, t) { return R.camera3D([0, 4.4 - 0.6 * M.seg(t, 0, 9), 7.2 + 0.4 * M.seg(t, 0, 9)], [0, 0.2, 0], 2 * Math.atan(Math.tan(0.45) * R.H / 1920)); },
        // Orbit clock: real time through the replay, then easing to a halt.
        clock(t) { return t < this.a1 ? t : this.a1 + (1 - Math.exp(-(t - this.a1) * 1.5)) / 1.5; },
        place(k, t) {
            const r = 0.95 + k * 0.026, th = k * 2.39996 + this.clock(t) * 0.8 / Math.pow(r, 1.5), tilt = 0.32;
            const x = r * Math.cos(th), z = r * Math.sin(th);
            return [x, -z * Math.sin(tilt), z * Math.cos(tilt)];
        },
        size: (c) => 0.05 + 0.02 * Math.sqrt(c.n),
        // Where each name goes, worked out once on the planets at rest: the
        // top five first, then new composers, then the rest by pieces, each
        // taking the first free spot beside its planet or skipped.
        labels(ctx) {
            if (this.lab?.cb === ctx.cb) return this.lab.list;
            const { R, D, cb } = ctx, g = R.g, cam = this.cam(R, this.dur), list = D.composers;
            const sun = R.project(cam, [0, 0, 0]);
            const boxes = [[290, cb + 170, 790, cb + 375], [sun[0] - 95, sun[1] - 95, sun[0] + 95, sun[1] + 95]];
            const clashes = (b) => (b[0] < 40 || b[2] > 1040 || b[1] < cb + 170 || b[3] > cb + 1150 ? 99 : 0) +
                boxes.filter(o => b[0] < o[2] + 6 && b[2] > o[0] - 6 && b[1] < o[3] + 4 && b[3] > o[1] - 4).length;
            const hit = (b) => clashes(b) > 0;
            const at = list.map((c, k) => { const s = R.project(cam, this.place(k, this.dur)); return { x: s[0], y: s[1], r: 8 + 100 * this.size(c) }; });
            const disc = (p, f) => [p.x - p.r * f, p.y - p.r * f, p.x + p.r * f, p.y + p.r * f];
            at.slice(1).forEach((p, j) => boxes.push(disc(p, j < 4 ? 1 : 0.7)));
            const order = list.map((c, k) => k).slice(1).sort((a, b) => (a < 5 ? -1 : 0) - (b < 5 ? -1 : 0) || list[b].isNew - list[a].isNew || a - b);
            const out = [{ k: 0, dx: 0, dy: -110, align: 'center', fs: 40, alpha: 1 }];
            boxes.push([sun[0] - 70, sun[1] - 145, sun[0] + 70, sun[1] - 100]);
            for (const k of order) {
                const c = list[k], p = at[k], fs = k < 5 ? 32 : Math.round(21 + 0.9 * Math.sqrt(c.n));
                g.save(); g.font = `${k < 5 ? 800 : 600} ${fs}px Inter, "Helvetica Neue", system-ui, sans-serif`;
                const w = g.measureText(composerName(c.name)).width; g.restore();
                const out_ = Math.sign(p.x - sun[0]) || 1, gap = p.r + 4;
                const tries = [[out_ * gap, fs * 0.35, out_ > 0 ? 'left' : 'right'], [-out_ * gap, fs * 0.35, out_ > 0 ? 'right' : 'left'],
                    [0, -gap - 4, 'center'], [0, gap + fs * 0.8, 'center'],
                    ...(k < 5 ? [[out_ * gap, -fs * 0.6, out_ > 0 ? 'left' : 'right'], [out_ * gap, fs * 1.3, out_ > 0 ? 'left' : 'right'],
                        [-out_ * gap, -fs * 0.6, out_ > 0 ? 'right' : 'left'], [-out_ * gap, fs * 1.3, out_ > 0 ? 'right' : 'left']] : [])];
                // A planet's own disc never blocks its name; the top five always get one.
                const own = disc(p, k < 5 ? 1 : 0.7), mine = boxes.findIndex(o => o.every((v, i) => v === own[i]));
                if (mine >= 0) boxes.splice(mine, 1);
                const box = ([dx, dy, align]) => { const x0 = align === 'left' ? p.x + dx : align === 'right' ? p.x + dx - w : p.x - w / 2; return [x0, p.y + dy - fs * 0.8, x0 + w, p.y + dy + fs * 0.2]; };
                const pick = tries.find(tr => !hit(box(tr))) ??
                    (k < 5 ? tries.reduce((a, b) => clashes(box(b)) < clashes(box(a)) ? b : a) : null);
                if (mine >= 0) boxes.push(own);
                if (!pick) continue;
                boxes.push(box(pick));
                out.push({ k, dx: pick[0], dy: pick[1], align: pick[2], fs, alpha: k < 5 || c.isNew ? 1 : 0.6 });
            }
            this.lab = { cb, list: out };
            return out;
        },
        // Bar colour and row for each of the six that fly, from Top composers' layout.
        barOf(k, cb) { return { x: 90, y: cb + 420 + k * 118, col: k < 5 ? SERIES[k] : C.mute }; },
        // Planets arrive as notes, the big five low; then a whoosh as the six
        // leave orbit, and a note as each bar starts to grow.
        sound(ctx) {
            const list = ctx.D.composers, { a0, a1, T0, T1, handoff } = this, ev = [];
            list.forEach((c, k) => {
                const t = a0 + (a1 - a0) * c.first / 366;
                ev.push(k === 0 ? { kind: 'swell', t, f: 196, dur: 3, g: 0.05 }
                    : { kind: c.isNew ? 'chime' : 'pluck', t, c: k < 5 ? k - 5 : 1 + Math.floor(M.hash(k * 3.7) * 5), g: c.isNew ? 0.05 : 0.22, pan: M.hash(k * 1.3) * 1.4 - 0.7, lane: k < 5 ? 0 : 1 });
            });
            ev.push({ kind: 'whoosh', t: T0 + 0.2, dur: T1 - T0 - 0.1, g: 0.1, from: 250, to: 2200 });
            for (let k = 0; k < 6; k++) ev.push({ kind: 'pluck', t: T1 - handoff + 0.5 + k * 0.15, n: 7 - k, g: 0.34, pan: -0.3 });
            return Sound.thin(ev, 0.06);
        },
        render(t, ctx) {
            if (t >= this.T1) { ctx.bgClock = t; ctx.introDone = true; try { return this.bars.render(t - this.T1 + this.handoff, ctx); } finally { ctx.bgClock = undefined; ctx.introDone = false; } }
            const { R, cb, D } = ctx, g = R.g, list = D.composers, { a0, a1, T0, T1 } = this;
            const fo = M.seg(t, T0, T0 + 0.7), go = T0 + 0.2, flying = t >= go;
            begin(ctx, t, ACT.music, 0.9);
            const day = replay(t, a0, a1), cam = this.cam(R, t);
            this.b.reset(); this.s.reset(); this.f.reset();
            let shown = 0;
            list.forEach((c, k) => {
                const td = a0 + (a1 - a0) * c.first / 366, age = t - td;
                if (age < 0) return;
                shown++;
                const sc = M.outBack(M.seg(age, 0, 0.5)), keep = 1 - fo;
                const col = k < 5 ? SERIES[k] : c.isNew ? NEW : OLD;
                const flies = k < 6 && flying;
                if (k === 0) {
                    if (!flies) sp(this.b, 0, 0, 0, 0.8 * sc, rgb(col, 0.95), 1, 3);
                    sp(this.b, 0, 0, 0, 2.2 * sc, rgb(col, 0.14 * keep), 1, 0);
                    return;
                }
                const p = this.place(k, t);
                if (!flies) sp(this.b, p[0], p[1], p[2], this.size(c) * sc, rgb(col, ((k < 5 ? 1.3 : c.isNew ? 1.6 : 0.8) + 2.5 * Math.exp(-age * 3)) * (k < 6 ? 1 : keep)), 1, 3);
                if (c.isNew && age < 1.2) sp(this.b, p[0], p[1], p[2], 0.08 + age * 0.22, rgb(C.cream, 0.7 * (1 - age / 1.2)), 1, 2, 1, 0.1);
                // Orbit trail.
                const r = 0.95 + k * 0.026, tilt = 0.32;
                const trail = (k < 5 ? 0.35 : 0.1) * keep;
                if (trail <= 0) return;
                for (let i = 0; i < 72; i++) {
                    const u0 = i / 72 * Math.PI * 2, u1 = (i + 1) / 72 * Math.PI * 2;
                    const q = (u) => [r * Math.cos(u), -r * Math.sin(u) * Math.sin(tilt), r * Math.sin(u) * Math.cos(tilt)];
                    const a = q(u0), b2 = q(u1);
                    this.s.push(...a, 1.4, ...b2, 0, ...rgb(col, trail * M.seg(age, 0, 1)), 1);
                }
            });
            R.draw(this.s, cam); R.draw(this.b, cam);
            // The top six, on screen: from where each planet rests to the start of its bar.
            if (flying) {
                const camGo = this.cam(R, go), k2 = M.inOutCubic(M.seg(t, go, T1)), land = M.seg(t, T1 - 0.3, T1);
                for (let k = 0; k < 6 && k < list.length; k++) {
                    const c = list[k], w = k === 0 ? [0, 0, 0] : this.place(k, go), rad = k === 0 ? 0.8 : this.size(c);
                    const s0 = R.project(camGo, w), edge = R.project(camGo, [w[0] + rad * 0.71, w[1], w[2]]);
                    const r0 = Math.abs(edge[0] - s0[0]), bar = this.barOf(k, cb);
                    const x = M.mix(s0[0], bar.x, k2), y = M.mix(s0[1], bar.y, k2) - Math.sin(Math.PI * k2) * 60;
                    const r = M.mix(r0, 13, k2), a = M.hex(k < 5 ? SERIES[k] : c.isNew ? NEW : OLD), b = M.hex(bar.col);
                    const col = [0, 1, 2].map(i => M.mix(a[i], b[i], k2) * (k === 0 ? M.mix(0.95, 1.3, k2) : 1.3));
                    sp(this.f, x, y, 0, r / 0.71, col, 1, 3);
                    if (land > 0) sp(this.f, x, y, 0, 46, rgb(bar.col, 1.9 * land), 1, 0);
                }
                R.draw(this.f, R.camera2D());
            }

            const fi = M.seg(t, go + 0.3, T1);
            chrome(g, ctx, t, 'COMPOSERS', 1 - fo);
            if (fi > 0) {
                chrome(g, ctx, 99, 'TOP COMPOSERS', fi, false);
                T(g, `${composerName(list[0].name)}, again.`, 540, cb + 255, { size: 72, weight: 800, alpha: fi, rise: (1 - fi) * 36 });
            }
            FADE = 1 - fo;
            T(g, String(shown), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(255,209,102,.55)', ...enter(t, 0.3) });
            if (t < a1) monthTicker(g, ctx, day, cb + 355, M.seg(t, 0.6, 1));
            T(g, `${list.filter(c => c.isNew).length} new to me`, 540, cb + 355, { size: 32, weight: 600, font: 'Inter', ...enter(t, a1), alpha: 0.85 * M.seg(t, a1, a1 + 0.6) });
            const labs = this.labels(ctx);
            labs.forEach((l, j) => {
                const s = l.k === 0 ? R.project(cam, [0, 0, 0]) : R.project(cam, this.place(l.k, t));
                const e = enter(t, a1 + 0.5 + Math.min(j, 30) * 0.03, 0.5);
                T(g, composerName(list[l.k].name), s[0] + l.dx, s[1] + l.dy, { size: l.fs, weight: l.k < 5 ? 800 : 600, font: 'Inter', align: l.align, alpha: e.alpha * l.alpha });
            });
            legend(g, ctx, t - a1 - 0.6, cb + 1205, [['new to me', NEW], ['returning', OLD]]);
            const named = new Set(labs.map(l => l.k)), hidden = list.filter((c, k) => !named.has(k));
            if (hidden.length) T(g, `${hidden.length} more` + (hidden.every(c => c.n === 1) ? ', each played once' : ''), 540, cb + 1255, { size: 26, weight: 500, font: 'Inter', ...enter(t, a1 + 1.2), alpha: 0.6 * M.seg(t, a1 + 1.2, a1 + 1.8) });
            FADE = 1;
            R.end({ time: t, bloom: M.mix(1.0, 0.9, M.seg(t, T0, T1)) });
        },
    });

    // ─ Top composers, as bars of light.
    list.push({
        id: 'top-composers', name: 'Top composers', dur: 7, still: 6.6,
        init(ctx) { this.s = ctx.R.batch('seg', 16); this.b = ctx.R.batch('sprite', 16); },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.music, 0.9);
            const top = D.composers.slice(0, 6), max = top[0].n, x0 = 90, W = 900;
            this.s.reset(); this.b.reset();
            top.forEach((c, k) => {
                const y = cb + 420 + k * 118, grow = M.outExpo(M.seg(t, 0.5 + k * 0.15, 1.9 + k * 0.15));
                const col = k < 5 ? SERIES[k] : C.mute, x1 = x0 + Math.max(0.001, W * c.n / max * grow);
                this.s.push(x0 + 20, y, 0, 40, x1, y, 0, 0, ...rgb(col, 0.25), 1);   // halo
                this.s.push(x0 + 20, y, 0, 26, x1, y, 0, 0, ...rgb(col, 0.8), 1);
                sp(this.b, x1, y, 0, 46, rgb(col, 1.4 * (1 - grow) + 0.5), 1, 0);
                const e = enter(t, 0.4 + k * 0.15);
                T(g, composerName(c.name), x0, y - 36, { size: 38, weight: 800, align: 'left', ...e });
                T(g, `${fmt(c.n * grow)} · ${pct(c.n / D.totals.pieces)}`, 990, y - 36, { size: 30, weight: 600, font: 'Inter', align: 'right', ...e, alpha: e.alpha * 0.85 });
            });
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());
            const ti = ctx.introDone ? 99 : t;
            chrome(g, ctx, ti, 'TOP COMPOSERS');
            T(g, `${composerName(top[0].name)}, again.`, 540, cb + 255, { size: 72, weight: 800, ...enter(ti, 0.2) });
            const rest = D.totals.pieces - top.reduce((s, c) => s + c.n, 0);
            T(g, `+ ${D.composers.length - top.length} more composers, ${fmt(rest)} pieces`, 540, cb + 1150, { size: 30, weight: 500, font: 'Inter', ...enter(t, 2.2), alpha: 0.75 * M.seg(t, 2.2, 2.8) });
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ Works: a field of coins that flip over in a wave.
    list.push({
        id: 'works', name: 'Works', dur: 8, still: 7.6,
        init(ctx) {
            this.b = ctx.R.batch('sprite', 2 * ctx.D.works.length + 8);
            const works = ctx.D.works, cols = 21, sp_ = 42;
            this.coins = works.map((w, i) => {
                const r = Math.floor(i / cols), c = i % cols;
                return { ...w, x: 540 + (c - (cols - 1) / 2) * sp_ + (r % 2 ? sp_ / 4 : -sp_ / 4), y: r * sp_ * 0.92, r, c };
            });
            this.h = (Math.ceil(works.length / cols) - 1) * sp_ * 0.92;
        },
        // Soft ticks as the coins turn over, brighter for works new to me; a chime as
        // the rings mark the works played from every seat.
        sound() {
            const ev = this.coins.map((w, i) => ({ kind: 'pluck', t: 0.6 + (w.r * 0.9 + w.c * 0.35) * 0.075 + 0.35, c: w.nw ? 3 + (i % 2) : 1 + (i % 2), g: w.nw ? 0.12 : 0.08, pan: (w.x - 540) / 600 }));
            return [...Sound.thin(ev, 0.045), ...[0, 1, 2].map(i => ({ kind: 'chime', t: 4.0 + i * 0.12, c: 2 + i, g: 0.05, dur: 1.8 }))];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.music, 0.8);
            const y0 = cb + 750 - this.h / 2, ring = M.seg(t, 4.0, 4.6);
            this.b.reset();
            let flipped = 0;
            this.coins.forEach((w, i) => {
                const delay = 0.6 + (w.r * 0.9 + w.c * 0.35) * 0.075;
                const k = M.inOutCubic(M.seg(t, delay, delay + 0.7)), ang = Math.PI * (1 - k);
                if (k >= 0.5) flipped++;
                const front = k >= 0.5, col = front ? (w.nw ? NEW : OLD) : C.purple;
                const xs = Math.max(0.04, Math.abs(Math.cos(ang)));
                const bob = Math.sin(t * 1.4 + i * 0.3) * 2;
                const glow = front ? (w.nw ? 1 : 0.75) * (0.42 + 0.3 * Math.min(1, Math.sqrt(w.n) / 3)) + 1.5 * Math.exp(-(t - delay - 0.35) * 5) * (t > delay + 0.35) : 0.55;
                sp(this.b, w.x, y0 + w.y + bob, 0, 26, rgb(col, glow), 1, 1, 1, 0.2, xs);
                if (ring > 0 && allSeats(w.s)) sp(this.b, w.x, y0 + w.y + bob, 0, 24, rgb(C.coral, 0.9 * ring), 1, 2, 1, 0.16);
            });
            R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'DIFFERENT WORKS');
            T(g, String(flipped), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(76,201,240,.55)', ...enter(t, 0.3) });
            legend(g, ctx, t + 4.5, cb + 365, [[`${D.totals.newWorks} new to me`, NEW], [`${D.totals.works - D.totals.newWorks} returning`, OLD]]);
            T(g, `${fmt(D.totals.parts)} parts: each work, once for every part I played`, 540, cb + 1165, { size: 32, weight: 700, font: 'Inter', ...enter(t, 3.4) });
            const e2 = enter(t, 4.0);
            g.save(); g.globalAlpha = e2.alpha; g.strokeStyle = C.coral; g.lineWidth = 4;
            g.beginPath(); g.arc(540 - 300, cb + 1205 + e2.rise, 13, 0, Math.PI * 2); g.stroke(); g.restore();
            T(g, `${D.totals.allSeats} from 1st violin, 2nd violin and viola`, 540 - 275, cb + 1215, { size: 28, weight: 600, font: 'Inter', align: 'left', ...e2, alpha: e2.alpha * 0.9 });
            const tw = D.topWorks.find(w => !NOT_MOST_PLAYED.has(w.composer) && !NOT_MOST_PLAYED.has(`${w.composer} ${w.title}`));
            const e3 = enter(t, 4.6);
            if (tw) T(g, `Most played: ${composerName(tw.composer)} ${prettyTitle(tw.title)}, ${tw.n} times`, 540, cb + 1262, { size: 26, weight: 500, font: 'Inter', ...e3, alpha: e3.alpha * 0.75 });
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ Your seat: every piece falls into the column of the part you played.
    list.push({
        id: 'seat', name: 'My part', dur: 8, still: 7.6,
        init(ctx) {
            this.b = ctx.R.batch('sprite', ctx.D.pieces.length + 8);
            const cols = { V1: 0, V2: 1, VA: 2, VA2: 2 }, fill = [0, 0, 0];
            // Viola first in its column so VA2 sits on top.
            const order = ctx.D.pieces.map((p, i) => i).sort((a, b) => (ctx.D.pieces[a].p === 'VA2') - (ctx.D.pieces[b].p === 'VA2'));
            this.dots = [];
            for (const i of order) {
                const p = ctx.D.pieces[i], c = cols[p.p];
                if (c === undefined) continue;
                const k = fill[c]++;
                this.dots.push({ c, k, part: p.p, i, sx: M.hash(i * 2.3) * 1080, sy: -200 - M.hash(i * 4.1) * 900 });
            }
            this.fill = fill;
        },
        // Pizzicato from three registers: 1st violin high, 2nd in the middle, viola low.
        sound(ctx) {
            const len = ctx.D.pieces.length, reg = { V1: [2, 3, 4], V2: [0, 1, 2], VA: [-3, -2, -1], VA2: [-5, -4, -3] }, pan = [-0.5, 0, 0.5];
            return Sound.thin(this.dots.map(d => ({ kind: 'pluck', t: 0.4 + (d.i / len) * 3.6 + 1.1, c: reg[d.part][Math.floor(M.hash(d.i * 2.9) * 3)], g: 0.22, pan: pan[d.c], lane: d.c })), 0.055);
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.seats, 0.7);
            const base = cb + 1080, per = 14, gap = 17, cx = [230, 540, 850];
            this.b.reset();
            const landed = [0, 0, 0];
            for (const d of this.dots) {
                const tx = cx[d.c] + ((d.k % per) - (per - 1) / 2) * gap, ty = base - Math.floor(d.k / per) * gap;
                const start = 0.4 + (d.i / D.pieces.length) * 3.6, k = M.seg(t, start, start + 1.1);
                if (k <= 0) continue;
                const e = M.outCubic(k);
                const x = M.mix(d.sx, tx, e), y = M.mix(ctx.cb + d.sy * 0.3 - 200, ty, k * k) + Math.sin(k * Math.PI) * -60;
                if (k >= 1) landed[d.c]++;
                sp(this.b, x, y, 0, 8.2, rgb(PART[d.part], 1.0 + 2 * Math.exp(-(t - start - 1.1) * 6) * (k >= 1)), 1, 1, 1, 0.5);
            }
            R.draw(this.b, R.camera2D());
            chrome(g, ctx, t, 'MY PART');
            const label = ['1st violin', '2nd violin', 'Viola'];
            for (let c = 0; c < 3; c++) {
                const top = base - Math.ceil(landed[c] / per) * gap - 30;
                const e = enter(t, 4.3 + c * 0.12);
                T(g, fmt(landed[c]), cx[c], Math.min(top, base - 40) - 44, { size: 64, weight: 800, alpha: M.seg(t, 0.6, 1) });
                T(g, label[c], cx[c], Math.min(top, base - 40), { size: 28, weight: 600, font: 'Inter', ...e });
            }
            if (D.parts.VA2) { dot(g, 400, cb + 1170, 8, C.violet, M.seg(t, 5.3, 5.8)); T(g, `${D.parts.VA2} on second viola`, 420, cb + 1179, { size: 26, weight: 500, font: 'Inter', align: 'left', ...enter(t, 5.3), alpha: 0.7 * M.seg(t, 5.3, 5.8) }); }
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ A network grown day by day, from whichever pieces o.pieces picks.
    // The config's copy for a slide replaces its defaults.
    function networkSlide(o) {
        o = { ...o, ...CFG.copy?.[o.id] };
        return {
            id: o.id, name: o.name, dur: o.dur, still: o.dur - 0.4,
            init(ctx) {
                const D = ctx.D, pieces = o.pieces(D), cnt = new Map(), first = new Map();
                for (const p of pieces) for (const g of p.who) { cnt.set(g, (cnt.get(g) ?? 0) + 1); if (!first.has(g)) first.set(g, p.d); }
                const ids = [...cnt.keys()].sort((a, b) => cnt.get(b) - cnt.get(a) || a - b), local = new Map(ids.map((g, i) => [g, i]));
                this.P = ids.map(g => ({ g, n: cnt.get(g), first: first.get(g), isNew: D.people[g].isNew }));
                this.pieces = pieces.map(p => ({ d: p.d, who: p.who.map(g => local.get(g)) }));
                const edges = new Map();
                for (const p of this.pieces) for (let a = 0; a < p.who.length; a++) for (let b = a + 1; b < p.who.length; b++) {
                    const i = Math.min(p.who[a], p.who[b]), j = Math.max(p.who[a], p.who[b]), key = i * 4096 + j;
                    const e = edges.get(key) ?? { i, j, w: 0, first: p.d }; e.w++; edges.set(key, e);
                }
                this.edges = [...edges.values()];
                this.edgeIdx = new Map([...edges.keys()].map((k, idx) => [k, idx]));
                this.pos = ctx.cache['layout-' + o.id] ??= layout3D(this.P.length, this.edges, this.P.map(p => p.n));
                this.s = ctx.R.batch('seg', this.edges.length + this.P.length + 8);
                this.b = ctx.R.batch('sprite', this.P.length * 2 + 8);
            },
            // A soft note as each person joins; a chord on the closing word.
            sound() {
                const a0 = 0.6, a1 = o.dur - 2.6, tOf = (d) => a0 + (a1 - a0) * d / 366;
                const ev = Sound.thin(this.P.map((p, i) => ({ kind: p.isNew ? 'chime' : 'pluck', t: tOf(p.first), c: Math.floor(M.hash(i * 5.1) * 6), g: p.isNew ? 0.035 : 0.12, pan: M.hash(i * 2.2) * 1.2 - 0.6 })), 0.09);
                if (o.coda) ev.push(...[-3, -2, -1, 0].map((c, i) => ({ kind: 'pluck', t: a1 + 1.2 + i * 0.08, c, g: 0.3, pan: -0.3 + i * 0.2 })), { kind: 'chime', t: a1 + 1.5, c: 3, g: 0.06, dur: 2.4 });
                return ev;
            },
            render(t, ctx) {
                const { R, cb } = ctx, g = R.g, P = this.P;
                begin(ctx, t, o.bg, 0.9);
                const a0 = 0.6, a1 = o.dur - 2.6, day = replay(t, a0, a1), tOf = (d) => a0 + (a1 - a0) * d / 366;
                // Recent activity, decaying over a few days, plus totals so far.
                const so = new Float32Array(P.length), pulse = new Float32Array(P.length);
                const ew = new Float32Array(this.edges.length), ep = new Float32Array(this.edges.length);
                let you = 0;
                for (const p of this.pieces) {
                    if (p.d > day) break;
                    const k = Math.exp(-(day - p.d) / 2.5);
                    you = Math.max(you, k);
                    for (const i of p.who) { so[i]++; pulse[i] = Math.max(pulse[i], k); }
                    for (let a = 0; a < p.who.length; a++) for (let b = a + 1; b < p.who.length; b++) {
                        const i = Math.min(p.who[a], p.who[b]), j = Math.max(p.who[a], p.who[b]), idx = this.edgeIdx.get(i * 4096 + j);
                        ew[idx]++; ep[idx] = Math.max(ep[idx], k);
                    }
                }
                const ang = 0.5 + t * 0.2, dist = o.dist - 1.2 * M.inOutCubic(M.seg(t, 0, o.dur));
                const cam = R.camera3D([Math.sin(ang) * dist, 1.6 + Math.sin(t * 0.35) * 0.8, Math.cos(ang) * dist], [0, 0, 0], 0.9);
                const at = (i, age) => { const e = M.outCubic(M.seg(age, 0, 0.9)); const q = this.pos[i]; return [q[0] * e, q[1] * e, q[2] * e]; };
                this.s.reset(); this.b.reset();
                let shown = 0, fresh = 0;
                const vis = P.map((p) => { const age = t - tOf(p.first); if (age >= 0) { shown++; if (p.isNew) fresh++; } return age; });
                this.edges.forEach((e, idx) => {
                    if (!ew[idx] || vis[e.i] < 0 || vis[e.j] < 0) return;
                    const k = o.edge * (0.04 + 0.02 * Math.sqrt(ew[idx])) + 0.6 * ep[idx];
                    this.s.push(...at(e.i, vis[e.i]), 1.2 + 1.6 * ep[idx], ...at(e.j, vis[e.j]), 0, ...rgb(ep[idx] > 0.3 ? C.cream : o.edgeColor, k), 1);
                });
                // Once the names appear, the five named ring up and everyone else dims.
                const top5 = P.slice(0, 5).map(p => p.g);
                const focus = M.seg(t, a1 + 0.2, a1 + 0.8), named = (i) => i < 5 && ctx.name(P[i].g, top5);
                P.forEach((p, i) => {
                    if (vis[i] < 0) return;
                    const q = at(i, vis[i]);
                    if (pulse[i] > 0.4) this.s.push(0, 0, 0, 2.5, ...q, 0, ...rgb(C.gold, 0.6 * pulse[i]), 1);   // a beam from you
                    const col = p.isNew ? NEW : OLD, dim = named(i) ? 1 : 1 - 0.55 * focus;
                    const size = (0.04 + o.grow * Math.sqrt(so[i])) * M.outBack(M.seg(vis[i], 0, 0.5));
                    sp(this.b, ...q, size, rgb(col, (0.6 + 1.2 * pulse[i] + 2.5 * Math.exp(-vis[i] * 4)) * dim), 1, 3);
                    if (named(i) && focus > 0 && !ctx.initials) sp(this.b, ...q, size * 1.25 + 0.05, rgb(C.cream, 0.6 * focus), 1, 2, 1, 0.08);
                });
                sp(this.b, 0, 0, 0, 0.2, rgb(C.gold, 1.0 + 0.6 * you), 1, 3);
                sp(this.b, 0, 0, 0, 0.9, rgb(C.gold, 0.12 + 0.2 * you), 1, 0);
                R.draw(this.s, cam); R.draw(this.b, cam);

                scrim(g, 540, cb + 265, 380, 150);
                scrim(g, 540, cb + 1175 + (o.coda ? 30 : 0), 400, o.coda ? 110 : 70);
                chrome(g, ctx, t, o.kicker);
                T(g, String(shown), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(76,201,240,.55)', ...enter(t, 0.3) });
                if (t < a1) monthTicker(g, ctx, day, cb + 355, M.seg(t, 0.6, 1));
                else T(g, o.unit(ctx.D), 540, cb + 355, { size: 32, weight: 600, font: 'Inter', ...enter(t, a1), alpha: 0.85 * M.seg(t, a1, a1 + 0.6) });
                // Name the closest few once it's grown: initials sit on their nodes,
                // names hang off to the side.
                const mid = R.project(cam, [0, 0, 0]), pt = R.project(cam, [0, -0.32, 0]);
                const who = P.slice(0, 5).map((p, i) => {
                    const sc = R.project(cam, this.pos[i]), e = enter(t, a1 + 0.4 + i * 0.1);
                    return { x: sc[0], y: sc[1], text: ctx.name(p.g, top5), alpha: e.alpha };
                }).filter(c => c.text);
                if (ctx.initials) nodeBadges(g, who, [{ x: pt[0], y: pt[1] + 18, r: 22 }]);
                else callouts(g, who, mid[0]);
                T(g, 'me', pt[0], pt[1] + 26, { size: 26, weight: 700, font: 'Inter', color: C.gold, ...enter(t, 1) });
                legend(g, ctx, t - (a1 + 0.2) + 0.8, cb + 1150, [[`${fresh} new to me`, NEW], [`${shown - fresh} returning`, OLD]]);
                if (o.coda) T(g, o.coda, 540, cb + 1240, { size: 44, weight: 800, ...enter(t, a1 + 1.2) });
                R.end({ time: t, bloom: 1.1 });
            },
        };
    }
    list.push(networkSlide({
        id: 'network', name: 'Network', dur: 12, kicker: 'MY MUSICAL NETWORK', bg: ACT.people, dist: 8.6, edge: 1, grow: 0.006, edgeColor: C.violet,
        pieces: (D) => D.pieces, unit: () => 'musicians played with me',
    }));
    const byComposer = (D, name) => { const c = D.composers.findIndex(x => x.name === name); return D.pieces.filter(p => p.c === c); };
    const daysOf = (pieces) => new Set(pieces.map(p => p.d)).size;
    list.push(networkSlide({
        id: 'haydn-circle', name: 'Haydn circle', dur: 11, kicker: 'MY HAYDN CIRCLE', bg: ACT.feats, dist: 9.6, edge: 1.5, grow: 0.007, edgeColor: C.cyan,
        pieces: (D) => byComposer(D, 'Haydn'),
        unit: (D) => `musicians on ${daysOf(byComposer(D, 'Haydn'))} days of Haydn`,
    }));
    list.push(networkSlide({
        id: 'boccherini-circle', name: 'Boccherini circle', dur: 11, kicker: 'MY BOCCHERINI CIRCLE', bg: ACT.feats, dist: 9.6, edge: 2.5, grow: 0.009, edgeColor: C.gold,
        pieces: (D) => byComposer(D, 'Boccherini'),
        unit: (D) => `musicians I shared Boccherini with, on ${D.boccherini.sessions} days`,
    }));

    // Force layout in 3D, run once: everyone tied to you (at the origin) by
    // how often you played, and to each other by how often they shared a piece.
    function layout3D(n, edges, counts) {
        const p = new Float32Array(n * 3), v = new Float32Array(n * 3), f = new Float32Array(n * 3);
        const maxc = Math.max(...counts);
        for (let i = 0; i < n; i++) {
            const u = M.hash(i + 0.1) * Math.PI * 2, w = Math.acos(2 * M.hash(i + 0.7) - 1), r = 1 + 2 * M.hash(i + 0.3);
            p.set([r * Math.sin(w) * Math.cos(u), r * Math.cos(w), r * Math.sin(w) * Math.sin(u)], i * 3);
        }
        for (let it = 0; it < 360; it++) {
            f.fill(0);
            for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
                const dx = p[i * 3] - p[j * 3], dy = p[i * 3 + 1] - p[j * 3 + 1], dz = p[i * 3 + 2] - p[j * 3 + 2];
                const d2 = dx * dx + dy * dy + dz * dz + 0.01, k = 0.03 / d2;
                f[i * 3] += dx * k; f[i * 3 + 1] += dy * k; f[i * 3 + 2] += dz * k;
                f[j * 3] -= dx * k; f[j * 3 + 1] -= dy * k; f[j * 3 + 2] -= dz * k;
            }
            for (const e of edges) {
                const i = e.i, j = e.j;
                const dx = p[j * 3] - p[i * 3], dy = p[j * 3 + 1] - p[i * 3 + 1], dz = p[j * 3 + 2] - p[i * 3 + 2];
                const d = Math.hypot(dx, dy, dz) + 1e-4, k = 0.012 * Math.sqrt(Math.min(e.w, 20)) * (d - 0.6) / d;
                f[i * 3] += dx * k; f[i * 3 + 1] += dy * k; f[i * 3 + 2] += dz * k;
                f[j * 3] -= dx * k; f[j * 3 + 1] -= dy * k; f[j * 3 + 2] -= dz * k;
            }
            for (let i = 0; i < n; i++) {
                const d = Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) + 1e-4;
                const L = 0.7 + 1.9 * (1 - Math.sqrt(counts[i] / maxc)), k = 0.02 * (d - L) / d;
                for (let a = 0; a < 3; a++) { v[i * 3 + a] = (v[i * 3 + a] - p[i * 3 + a] * k + f[i * 3 + a]) * 0.82; p[i * 3 + a] += Math.max(-0.2, Math.min(0.2, v[i * 3 + a])); }
            }
        }
        let R0 = 0;
        for (let i = 0; i < n; i++) R0 = Math.max(R0, Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
        const s = 2.5 / R0;
        return Array.from({ length: n }, (_, i) => [p[i * 3] * s, p[i * 3 + 1] * s, p[i * 3 + 2] * s]);
    }

    // ─ When you play: a 24-hour radial histogram, swept by a clock hand.
    list.push({
        id: 'clock', name: 'Clock', dur: 8, still: 7.6,
        init(ctx) { this.s = ctx.R.batch('seg', 64); this.b = ctx.R.batch('sprite', 64); },
        // Each hour plucks as the hand passes it, louder for the busier hours.
        sound(ctx) {
            const hrs = ctx.D.hours, max = Math.max(...hrs), a0 = 0.6, a1 = 4.8, ev = [];
            for (let h = 0, t = a0; h < 24; h++) {
                while (t < a1 && 24 * M.inOutCubic(M.seg(t, a0, a1)) < h) t += 0.005;
                if (hrs[h]) ev.push({ kind: 'pluck', t, c: Math.round(4 * hrs[h] / max), g: 0.12 + 0.4 * hrs[h] / max, pan: Math.sin((h + 0.5) / 24 * Math.PI * 2) * 0.7 });
            }
            return ev;
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, hrs = D.hours, max = Math.max(...hrs);
            begin(ctx, t, ACT.year, 0.7);
            const cx = 540, cy = cb + 740, r0 = 100, L = 220, a0 = 0.6, a1 = 4.8;
            const H = 24 * M.inOutCubic(M.seg(t, a0, a1));
            // The three-hour window with the most starts.
            let peak = 0; for (let h = 0; h < 24; h++) if (hrs[h] + hrs[(h + 1) % 24] + hrs[(h + 2) % 24] > hrs[peak] + hrs[(peak + 1) % 24] + hrs[(peak + 2) % 24]) peak = h;
            const inPeak = (h) => (h - peak + 24) % 24 < 3;
            this.s.reset(); this.b.reset();
            for (let h = 0; h < 24; h++) {
                const a = (h + 0.5) / 24 * Math.PI * 2, grow = M.outCubic(M.seg(H, h, h + 2.5)), len = L * hrs[h] / max * grow;
                if (len < 1) continue;
                const s = Math.sin(a), c = -Math.cos(a);
                this.s.push(cx + s * r0, cy + c * r0, 0, 34, cx + s * (r0 + len), cy + c * (r0 + len), 0, 0, ...rgb(inPeak(h) ? C.gold : C.coral, inPeak(h) ? 1.5 : 0.75), 1);
            }
            const ha = H / 24 * Math.PI * 2;
            this.s.push(cx, cy, 0, 3, cx + Math.sin(ha) * (r0 + L + 30), cy - Math.cos(ha) * (r0 + L + 30), 0, 0, ...rgb(C.cream, 1.2 * (1 - M.seg(t, a1, a1 + 0.6))), 1);
            sp(this.b, cx, cy, 0, (r0 - 14) / 0.96, rgb(C.cream, 0.5), 1, 2, 1, 4 / ((r0 - 14) / 0.96));
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());
            chrome(g, ctx, t, 'WHEN I PLAY');
            for (const [h, label] of [[0, 'midnight'], [6, '6 am'], [12, 'noon'], [18, '6 pm']]) {
                const a = h / 24 * Math.PI * 2;
                T(g, label, cx + Math.sin(a) * (r0 + L + 50), cy - Math.cos(a) * (r0 + L + 50) + 9, { size: 26, weight: 600, font: 'Inter', alpha: 0.6 * M.seg(t, 0.3, 0.9) });
            }
            const pn = hrs[peak] + hrs[(peak + 1) % 24] + hrs[(peak + 2) % 24];
            const hh = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
            T(g, `${hh(peak)}–${hh((peak + 3) % 24)}`, 540, cb + 225, { size: 72, weight: 800, ...enter(t, 0.2) });
            T(g, `${pct(pn / D.totals.pieces)} of my pieces started then`, 540, cb + 275, { size: 32, weight: 500, font: 'Inter', ...enter(t, 0.5), alpha: 0.8 * M.seg(t, 0.5, 1.1) });
            const late = hrs.slice(0, 5).reduce((a, b) => a + b, 0);
            const WD = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
            const bw = D.weekdays.indexOf(Math.max(...D.weekdays));
            T(g, 'Each bar: pieces started in that hour', 540, cb + 1198, { size: 26, weight: 500, font: 'Inter', alpha: 0.65 * M.seg(t, a1, a1 + 0.6) });
            T(g, `${late} pieces after midnight · busiest on ${WD[bw]}`, 540, cb + 1250, { size: 30, weight: 600, font: 'Inter', ...enter(t, a1 + 0.3) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    const NOT_MOST_PLAYED = new Set(CFG.exclude?.mostPlayed);

    // ─ Complete cycles: a ring per composer tab and seat, filled to the share played.
    // The tabs are quartetroulette.com's lists; where one is a selection, the footnote says so.
    const CYCLE_NOTE = CFG.notes?.cycles ?? {};
    list.push({
        id: 'cycles', name: 'Complete cycles', dur: 9, still: 8.6,
        init(ctx) {
            const SEATS = ['V1', 'V2', 'VA'];
            const done = (c) => SEATS.filter(s => c[s] === c.n).length;
            this.rows = [...ctx.D.cycles].sort((a, b) => done(b) - done(a) || (b.any === b.n) - (a.any === a.n) || b.n - a.n);
            this.composers = this.rows.filter(c => c.any === c.n).length;
            this.single = this.rows.reduce((a, c) => a + done(c), 0);
        },
        // A chime as each ring closes, voiced as a chord across the four columns;
        // a soft pluck where a ring stops short.
        sound() {
            const ev = [], keys = ['V1', 'V2', 'VA', 'any'], chord = [0, 1, 2, 3];
            this.rows.forEach((c, i) => keys.forEach((key, j) => {
                const a = 0.7 + i * 0.22, full = c[key] === c.n;
                if (!c[key]) return;
                ev.push(full ? { kind: 'chime', t: a + 1.1 + j * 0.08, c: chord[j], g: 0.07, pan: -0.45 + j * 0.3, dur: 1.4 }
                    : { kind: 'pluck', t: a + 1.1 + j * 0.08, c: chord[j] - 3, g: 0.14, pan: -0.45 + j * 0.3 });
            }));
            return ev;
        },
        render(t, ctx) {
            const { R, cb } = ctx, g = R.g;
            begin(ctx, t, ACT.feats, 0.6);
            chrome(g, ctx, t, 'COMPLETE CYCLES');
            T(g, `${this.composers} composers,`, 540, cb + 215, { size: 60, weight: 800, ...enter(t, 0.2) });
            T(g, 'every quartet.', 540, cb + 285, { size: 60, weight: 800, color: C.gold, ...enter(t, 0.35) });
            const cols = [['1st vn', 'V1', PART.V1], ['2nd vn', 'V2', PART.V2], ['viola', 'VA', PART.VA], ['any part', 'any', C.cream]];
            const X = [560, 690, 820, 960], y0 = cb + 420, step = 70, r = 24, head = M.seg(t, 0.5, 1);
            cols.forEach(([label, , col], j) => T(g, label, X[j], cb + 365, { size: 26, weight: 700, font: 'Inter', color: col, alpha: head * (j === 3 ? 0.8 : 1) }));
            this.rows.forEach((c, i) => {
                const y = y0 + i * step, a = 0.7 + i * 0.22, e = enter(t, a, 0.5);
                const note = CYCLE_NOTE[c.c] ? '*' : '';
                T(g, composerName(c.c) + note, 90, y + 10, { size: 32, weight: 700, font: 'Inter', align: 'left', ...e });
                T(g, String(c.n), 470, y + 10, { size: 26, weight: 600, font: 'Inter', align: 'right', alpha: 0.6 * e.alpha });
                cols.forEach(([, key, col], j) => {
                    const k = M.outCubic(M.seg(t, a + 0.15 + j * 0.08, a + 1.1 + j * 0.08)), f = c[key] / c.n, full = c[key] === c.n;
                    g.save(); g.lineWidth = 6; g.lineCap = 'round';
                    g.globalAlpha = 0.18 * e.alpha; g.strokeStyle = C.cream;
                    g.beginPath(); g.arc(X[j], y, r, 0, Math.PI * 2); g.stroke();
                    g.globalAlpha = e.alpha; g.strokeStyle = col;
                    if (f > 0) { g.beginPath(); g.arc(X[j], y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f * k); g.stroke(); }
                    // A closed ring fills in and takes a check. Not gold: gold is already 2nd violin.
                    const fill = full ? M.outCubic(M.seg(t, a + 1.1 + j * 0.08, a + 1.4 + j * 0.08)) : 0;
                    if (fill > 0) {
                        g.globalAlpha = e.alpha * fill; g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 18;
                        g.beginPath(); g.arc(X[j], y, r + 3, 0, Math.PI * 2); g.fill();
                        g.shadowBlur = 0; g.strokeStyle = C.ink; g.lineWidth = 5;
                        g.beginPath(); g.moveTo(X[j] - 10, y + 1); g.lineTo(X[j] - 3, y + 8); g.lineTo(X[j] + 11, y - 8); g.stroke();
                    }
                    g.restore();
                    if (!full && k >= 1) T(g, String(c[key]), X[j], y + 9, { size: 22, weight: 700, font: 'Inter', alpha: 0.75 * e.alpha });
                });
            });
            const end = 0.7 + this.rows.length * 0.22 + 1.2, e2 = enter(t, end);
            T(g, `${this.single} complete cycles on a single part`, 540, cb + 1150, { size: 30, weight: 600, font: 'Inter', ...e2 });
            const notes = this.rows.filter(c => CYCLE_NOTE[c.c]).map(c => '* ' + CYCLE_NOTE[c.c]);
            notes.forEach((n, i) => T(g, n, 540, cb + 1222 + i * 32, { size: 24, weight: 500, font: 'Inter', alpha: 0.6 * e2.alpha }));
            R.end({ time: t, bloom: 0.7 });
        },
    });

    // ─ Outro: the year dissolves behind a stat card.
    list.push({
        id: 'outro', name: 'Outro', dur: 8, still: 7.6,
        init(ctx) { this.s = ctx.R.batch('seg', 32); },
        // The close: a G major chord under "Da capo."
        sound() {
            return [...[98, 146.83, 196, 246.94].map((f) => ({ kind: 'swell', t: 2.9, f, dur: 4.8, g: 0.04 })),
                ...[-3, -2, -1, 0].map((c, i) => ({ kind: 'pluck', t: 3.2 + i * 0.09, c, g: 0.35, pan: -0.3 + i * 0.2 })),
                { kind: 'chime', t: 3.5, c: 3, g: 0.07, dur: 3 }];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, T0 = D.totals;
            const haydn = D.cycles.find(c => c.c === 'Haydn'), haydnCycles = ['V1', 'V2', 'VA'].filter(s => haydn[s] === haydn.n).length;
            begin(ctx, t, ACT.year, 1.0);
            R.drawParticles(ctx.cache.title, R.camera2D(540, cb + 690), {
                k: 1 - M.seg(t, 0.2, 3.5), time: t + 20, size: 3.0, turb: 300,
                c0: rgb(C.cream, 0.22), c1: rgb(C.pink, 0.45),
            });
            const tiles = [
                [fmt(T0.pieces), 'pieces'], [String(T0.days), 'days'],
                [String(T0.composers), 'composers'], [String(T0.people), 'musicians'],
                [String(T0.newPeople), 'new faces'], [String(T0.works), 'works'],
                [String(haydnCycles), 'Haydn cycles'], [String(D.boccherini.titles.length), 'Boccherini quartets'],
            ];
            this.s.reset();
            const w = 430, h = 168, gx = 40, gy = 26, x0 = 540 - w - gx / 2, y0 = cb + 290;
            tiles.forEach(([v, l], i) => {
                const c = i % 2, r = Math.floor(i / 2), x = x0 + c * (w + gx), y = y0 + r * (h + gy);
                const k = M.outCubic(M.seg(t, 0.8 + i * 0.12, 1.6 + i * 0.12));
                const col = rgb(SERIES[i % 5], 0.9 * k);
                const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
                for (let e = 0; e < 4; e++) {
                    const [ax, ay] = corners[e], [bx, by] = corners[(e + 1) % 4];
                    this.s.push(ax, ay, 0, 3, M.mix(ax, bx, k), M.mix(ay, by, k), 0, 0, ...col, 1);
                }
                const q = enter(t, 1 + i * 0.12);
                T(g, v, x + w / 2, y + 100, { size: 80, weight: 800, ...q });
                T(g, l, x + w / 2, y + 142, { size: 28, weight: 600, font: 'Inter', ...q, alpha: q.alpha * 0.8 });
            });
            R.draw(this.s, R.camera2D());
            chrome(g, ctx, t, `THAT WAS ${D.year}`);
            T(g, 'Da capo.', 540, cb + 1165, { size: 72, weight: 800, ...enter(t, 3.2) });
            T(g, `See you in ${D.year + 1}.`, 540, cb + 1220, { size: 32, weight: 500, font: 'Inter', ...enter(t, 3.6), alpha: 0.8 * M.seg(t, 3.6, 4.2) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ Pieces per day: every day you played drops into a column by its count,
    // then the curves that would and wouldn't explain the shape.
    list.push({
        id: 'per-day', name: 'Pieces per day', dur: 9, still: 8.6,
        init(ctx) {
            const days = ctx.D.daily.map((n, d) => ({ n, d })).filter(x => x.n), hist = [];
            for (const x of days) { x.k = hist[x.n] ?? 0; hist[x.n] = x.k + 1; }
            this.days = days; this.max = Math.max(...days.map(x => x.n));
            this.mode = hist.indexOf(Math.max(...hist.filter(Boolean))); this.modeN = hist[this.mode];
            const N = days.length, ln = days.map(x => Math.log(x.n));
            const mu = ln.reduce((a, b) => a + b) / N, s = Math.sqrt(ln.reduce((a, b) => a + (b - mu) ** 2, 0) / N);
            const mean = days.reduce((a, x) => a + x.n, 0) / N, sd = Math.sqrt(days.reduce((a, x) => a + (x.n - mean) ** 2, 0) / N);
            this.mean = mean;
            // Expected days at each count, binned at ±½ so a curve compares with the columns.
            this.models = {
                logn: (n) => N * (Phi((Math.log(n + 0.5) - mu) / s) - Phi((Math.log(Math.max(n - 0.5, 1e-6)) - mu) / s)),
                norm: (n) => N * (Phi((n + 0.5 - mean) / sd) - Phi((n - 0.5 - mean) / sd)),
            };
            this.b = ctx.R.batch('sprite', N + 16); this.s = ctx.R.batch('seg', 800);
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, 'deep', 0.7);
            const per = 2, gap = 15, base = cb + 1000, colW = 900 / this.max;
            const X = (n) => 90 + (n - 0.5) * colW, rowsH = (c) => c / per * gap;
            const a0 = 0.6, a1 = 5.4, day = replay(t, a0, a1);
            this.b.reset(); this.s.reset();
            for (const x of this.days) {
                const ti = a0 + (a1 - a0) * x.d / 366, k = M.seg(t, ti, ti + 0.7);
                if (k <= 0) continue;
                const tx = X(x.n) + ((x.k % per) - (per - 1) / 2) * gap, ty = base - Math.floor(x.k / per) * gap - 6;
                const y = M.mix(cb + 380, ty, k * k), big = x.n === this.max;
                const col = big ? C.gold : C.pink;
                sp(this.b, tx, y, 0, 8, rgb(col, (big ? 1.6 : 0.9) + 2 * Math.exp(-(t - ti - 0.7) * 6) * (k >= 1)), 1, 1, 1, 0.4);
            }
            // The bell curve first, dashed, then the skewed fit over it.
            const curve = (f, col, w, a, dashed, inten) => {
                const n0 = 0.6, n1 = this.max + 0.4, steps = 160, upto = n0 + (n1 - n0) * a;
                for (let i = 0; i < steps; i++) {
                    const u0 = n0 + (n1 - n0) * i / steps, u1 = n0 + (n1 - n0) * (i + 1) / steps;
                    if (u1 > upto || (dashed && i % 4 > 1)) continue;
                    this.s.push(X(u0), base - rowsH(f(u0)), 0, w, X(u1), base - rowsH(f(u1)), 0, 0, ...rgb(col, inten), 1);
                }
            };
            curve(this.models.norm, C.cream, 3, M.inOutCubic(M.seg(t, a1 + 0.3, a1 + 1.3)), true, 0.6);
            curve(this.models.logn, C.gold, 5, M.inOutCubic(M.seg(t, a1 + 1.2, a1 + 2.3)), false, 0.75);
            this.s.push(80, base + 12, 0, 2, 1000, base + 12, 0, 0, ...rgb(C.cream, 0.3), 1);
            R.draw(this.b, R.camera2D()); R.draw(this.s, R.camera2D());

            chrome(g, ctx, t, 'PIECES PER DAY');
            T(g, `Usually ${this.mode}.`, 540, cb + 240, { size: 72, weight: 800, ...enter(t, 0.2) });
            T(g, `${this.modeN} days of ${this.mode} pieces · average ${this.mean.toFixed(1)}`, 540, cb + 300, { size: 32, weight: 500, font: 'Inter', ...enter(t, 0.5), alpha: 0.8 * M.seg(t, 0.5, 1.1) });
            if (t < a1) monthTicker(g, ctx, day, cb + 360, M.seg(t, 0.6, 1));
            for (let n = 1; n <= this.max; n++) {
                if (n > 1 && n % 2 && n !== this.max) continue;
                T(g, String(n), X(n), base + 46, { size: 22, weight: 600, font: 'Inter', alpha: 0.55 * M.seg(t, 0.4, 1) });
            }
            T(g, 'pieces in a day', 540, base + 84, { size: 24, weight: 600, font: 'Inter', alpha: 0.55 * M.seg(t, 0.4, 1) });
            const big = this.days.find(x => x.n === this.max), e = enter(t, a1);
            T(g, `${shortDate(isoOf(D.year, big.d))}`, X(this.max) - 6, base - 40, { size: 24, weight: 700, font: 'Inter', align: 'right', ...e });
            legend(g, ctx, t - (a1 + 0.6) + 0.8, cb + 1150, [['bell curve', C.cream], ['lognormal fit', C.gold]]);
            T(g, 'Not a bell curve: most days are short, a few run long.', 540, cb + 1220, { size: 28, weight: 500, font: 'Inter', ...enter(t, a1 + 2.2), alpha: 0.75 * M.seg(t, a1 + 2.2, a1 + 2.8) });
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ Viola, year by year: every viola piece in the log, stacked by year.
    list.push({
        id: 'viola', name: 'Viola', dur: 8, still: 7.6,
        init(ctx) {
            const Y = ctx.D.violaYears, total = Y.reduce((a, y) => a + y.va, 0);
            this.Y = Y; this.dots = []; let idx = 0;
            Y.forEach((y, j) => { for (let k = 0; k < y.va; k++) this.dots.push({ j, k, i: idx++ }); });
            this.total = total;
            this.b = ctx.R.batch('sprite', total + Y.length + 8);
        },
        // Viola-register plucks as the dots fall, this year's the strongest. As this
        // year's column glows, the viola's open strings, C G D A, plucked upwards: the
        // title plucks the violin's, and the low C is the string a violin doesn't have.
        sound() {
            const n = this.Y.length;
            const ev = this.dots.map(d => ({ kind: 'pluck', t: 0.5 + 4.6 * d.i / this.total + 0.6, c: -3 + (d.k % 3), g: d.j === n - 1 ? 0.18 : 0.1, pan: -0.6 + 1.2 * d.j / Math.max(1, n - 1) }));
            return [...Sound.thin(ev.filter(e => e.t < 5.1), 0.06),
                ...[130.81, 196, 293.66, 440].map((f, s) => ({ kind: 'pluck', t: 5.2 + s * 0.22, f, g: s ? 0.5 : 0.65, pan: -0.3 + s * 0.2 }))];
        },
        render(t, ctx) {
            const { R, cb } = ctx, g = R.g, Y = this.Y, n = Y.length, last = Y[n - 1], prev = Y[n - 2];
            begin(ctx, t, ACT.seats, 0.8);
            const per = 5, gap = 13, base = cb + 1010, colX = (j) => 540 + (j - (n - 1) / 2) * 90;
            const landed = new Array(n).fill(0);
            this.b.reset();
            for (const d of this.dots) {
                const ti = 0.5 + 4.6 * d.i / this.total, k = M.seg(t, ti, ti + 0.6);
                if (k <= 0) continue;
                if (k >= 1) landed[d.j]++;
                const tx = colX(d.j) + ((d.k % per) - (per - 1) / 2) * gap, ty = base - Math.floor(d.k / per) * gap;
                const age = d.j === n - 1 ? 1.15 : d.j === n - 2 ? 0.85 : 0.55;
                sp(this.b, tx, M.mix(cb + 400, ty, k * k), 0, 7, rgb(C.cyan, age + 2.2 * Math.exp(-(t - ti - 0.6) * 6) * (k >= 1)), 1, 1, 1, 0.4);
            }
            const done = M.seg(t, 5.1, 6.2);
            sp(this.b, colX(n - 1), base - 220, 0, 360, rgb(C.cyan, 0.18 * done), 1, 0);
            R.draw(this.b, R.camera2D());
            chrome(g, ctx, t, 'MORE VIOLA');
            T(g, fmt(landed[n - 1]), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(76,201,240,.55)', ...enter(t, 0.3) });
            T(g, `pieces on viola in ${last.y}`, 540, cb + 355, { size: 32, weight: 600, font: 'Inter', ...enter(t, 0.5), alpha: 0.85 * M.seg(t, 0.5, 1.1) });
            Y.forEach((y, j) => {
                const cur = j === n - 1;
                T(g, `’${String(y.y).slice(2)}`, colX(j), base + 44, { size: cur ? 26 : 22, weight: cur ? 800 : 600, font: 'Inter', alpha: (cur ? 1 : 0.55) * M.seg(t, 0.3, 0.9) });
                if (y.va && landed[j] === y.va) T(g, String(y.va), colX(j), base - Math.ceil(y.va / per) * gap - 18, { size: cur ? 34 : 24, weight: 700, font: 'Inter', alpha: cur ? 1 : 0.75 });
            });
            const x = last.va / prev.va, times = x.toFixed(1).replace(/\.0$/, '');
            T(g, `${times}× ${prev.y}, which was already a record`, 540, cb + 1150, { size: 32, weight: 600, font: 'Inter', ...enter(t, 5.6) });
            T(g, `${pct(last.va / last.n)} of my pieces, up from ${pct(prev.va / prev.n)}`, 540, cb + 1205, { size: 30, weight: 500, font: 'Inter', ...enter(t, 5.9), alpha: 0.75 * M.seg(t, 5.9, 6.5) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ Haydn three times over: one ring of beads per seat, lit as each
    // quartet is first played from that chair this year.
    list.push({
        id: 'haydn', name: 'Haydn ×3', dur: 10, still: 9.6, quotes: true,
        init(ctx) { this.b = ctx.R.batch('sprite', 3 * ctx.D.haydn.n * 2 + 32); },
        // Op. 33 No. 5's "How do you do?" greets the slide, beads arrive as soft plucks
        // by seat, and since that quartet ends with its opening, so does the last ring.
        sound(ctx) {
            const H = ctx.D.haydn, a0 = 0.6, a1 = 7.2, at = (d) => a0 + (a1 - a0) * d / 366;
            const reg = { V1: [2, 3, 4], V2: [0, 1, 2], VA: [-3, -2, -1] }, pan = { V1: -0.4, V2: 0, VA: 0.4 };
            const seats = Object.keys(reg).filter(s => H.seats[s]);
            const beads = seats.flatMap(s => H.seats[s].days.map((d, i) => d === null ? null : { kind: 'pluck', t: at(d), c: reg[s][i % 3], g: 0.035, pan: pan[s], lane: s }).filter(Boolean));
            const done = seats.map(s => H.seats[s].done).filter(d => d !== null).sort((a, b) => a - b);
            const rings = done.slice(0, -1).map((d, i) => ({ kind: 'chime', t: at(d), c: 3 + i, g: 0.07, dur: 2 }));
            return [...Sound.quote(ctx.quotes.haydn, 0.35), ...Sound.thin(beads, 0.14), ...rings, ...(done.length ? Sound.quote(ctx.quotes.haydn, at(done.at(-1))) : [])];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, H = D.haydn, n = H.n;
            begin(ctx, t, ACT.feats, 0.8);
            const cx = 540, cy = cb + 660, a0 = 0.6, a1 = 7.2, day = replay(t, a0, a1);
            const rings = [['V1', 296, '1st violin'], ['V2', 240, '2nd violin'], ['VA', 184, 'Viola']];
            this.b.reset();
            let cycles = 0;
            const status = rings.map(([seat, Rr], r) => {
                const S = H.seats[seat], col = PART[seat], spin = t * 0.035 * (r % 2 ? -1 : 1);
                let lit = 0;
                S.days.forEach((d, i) => {
                    const a = i / n * Math.PI * 2 + spin, x = cx + Rr * Math.sin(a), y = cy - Rr * Math.cos(a);
                    const on = d !== null && d <= day;
                    if (on) lit++;
                    if (!on) { sp(this.b, x, y, 0, 7, rgb(C.purple, 1.4), 1, 1); return; }
                    // Each repeat from this seat makes the bead bigger and brighter.
                    const seen = S.plays[i].filter(p => p <= day), age = (day - Math.max(...seen)) / 366 * (a1 - a0);
                    const more = Math.min(seen.length - 1, 5), grow = M.outBack(M.seg((day - d) / 366 * (a1 - a0), 0, 0.3));
                    sp(this.b, x, y, 0, (8 + 2.6 * more) * grow, rgb(col, 0.55 + 0.4 * more + 3 * Math.exp(-age * 5)), 1, 3);
                });
                const done = S.done !== null && day >= S.done;
                if (done) {
                    cycles++;
                    const age = (day - S.done) / 366 * (a1 - a0) + (t > a1 ? t - a1 : 0);
                    const w = Rr + 18 + 160 * M.outCubic(M.seg(age, 0, 1.2));
                    sp(this.b, cx, cy, 0, w / 0.94, rgb(col, 1.6 * (1 - M.seg(age, 0, 1.2))), 1, 2, 1, 10 / w);
                    sp(this.b, cx, cy, 0, (Rr + 14) / 0.96, rgb(col, 0.35 + 0.8 * Math.exp(-age * 2)), 1, 2, 1, 6 / (Rr + 14));
                }
                return { lit, done, S };
            });
            sp(this.b, cx, cy, 0, 260, rgb(C.gold, 0.06 + 0.05 * cycles), 1, 0);
            R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'HAYDN, THREE TIMES');
            T(g, `All ${n} Haydn quartets.`, 540, cb + 235, { size: 64, weight: 800, ...enter(t, 0.2) });
            T(g, 'On first violin, second violin and viola.', 540, cb + 295, { size: 32, weight: 500, font: 'Inter', ...enter(t, 0.5), alpha: 0.8 * M.seg(t, 0.5, 1.1) });
            T(g, String(cycles), cx, cy + 40, { size: 150, weight: 800, glow: 'rgba(255,209,102,.55)', alpha: M.seg(t, 0.6, 1) });
            T(g, cycles === 1 ? 'complete cycle' : 'complete cycles', cx, cy + 90, { size: 28, weight: 600, font: 'Inter', alpha: 0.8 * M.seg(t, 0.6, 1) });
            if (t < a1) monthTicker(g, ctx, day, cy - 120, M.seg(t, 0.6, 1));
            status.forEach(({ lit, done, S }, r) => {
                const y = cb + 1040 + r * 44, e = enter(t, 0.8 + r * 0.12), [seat, , label] = rings[r];
                dot(g, 300, y - 9, 9, PART[seat], e.alpha);
                T(g, label, 324, y, { size: 30, weight: 700, font: 'Inter', align: 'left', ...e });
                T(g, done ? `done ${shortDate(isoOf(D.year, S.done))}` : `${lit} of ${n}`, 780, y, { size: 30, weight: done ? 700 : 500, font: 'Inter', align: 'right', color: done ? C.gold : C.cream, ...e });
            });
            const totals = H.seats.V1.plays.map((_, i) => rings.reduce((s, [seat]) => s + H.seats[seat].plays[i].length, 0));
            const e = enter(t, a1 + 0.3);
            T(g, `${totals.filter(k => k > 3).length} of ${n} played more than three times, up to ${Math.max(...totals)}`, 540, cb + 1186, { size: 30, weight: 700, font: 'Inter', ...e });
            T(g, 'Brighter beads: played again on that part', 540, cb + 1230, { size: 26, weight: 500, font: 'Inter', ...e, alpha: e.alpha * 0.7 });
            R.end({ time: t, bloom: 1.1 });
        },
    });

    // ─ Boccherini: every quartet a tower on a spiral, in catalogue order,
    // raised the first time you played it.
    list.push({
        id: 'boccherini', name: 'Boccherini', dur: 10, still: 9.6, quotes: true,
        init(ctx) {
            const B = ctx.D.boccherini;
            this.b = ctx.R.batch('box', B.titles.length + 8); this.b.fog = BG.night.c0;
            this.glow = ctx.R.batch('sprite', B.titles.length + 8);
            this.cells = B.titles.map((title, i) => {
                const th = Math.sqrt(14 * (i + 2.5)), r = 0.075 * th;
                return { x: r * Math.cos(th), z: r * Math.sin(th), th, d: B.days[i], plays: B.plays[i], isNew: B.isNew[i] };
            });
        },
        // The slide plays under the opening of Op. 48 No. 5, from the Paris manuscripts.
        sound(ctx) { return Sound.quote(ctx.quotes.boccherini, 0.3); },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, B = D.boccherini;
            begin(ctx, t, ACT.feats, 0.6);
            const a0 = 0.6, a1 = 7.0, day = replay(t, a0, a1);
            const ang = 0.6 + t * 0.22, dist = 7.8 - 0.6 * M.seg(t, 0, 10), up = 4.4 + 1.6 * M.inOutCubic(M.seg(t, a1 - 0.5, a1 + 2));
            const cam = R.camera3D([Math.sin(ang) * dist, up, Math.cos(ang) * dist], [0, 0.6, 0], 0.9);
            this.b.reset(); this.glow.reset();
            let lit = 0;
            for (const c of this.cells) {
                const on = c.d !== null && c.d <= day, age = on ? (day - c.d) / 366 * (a1 - a0) + Math.max(0, t - a1) : 0;
                if (!on) { this.b.push(c.x, c.z, 0.03, -c.th, ...rgb(C.purple, 0.9), 0, 0.3, 0.16); continue; }
                lit++;
                const h = (0.25 + 0.11 * Math.min(c.plays, 8)) * M.outBack(M.seg(age, 0, 0.6), 1.3);
                const col = c.isNew ? NEW : OLD;
                this.b.push(c.x, c.z, h, -c.th, ...rgb(col, c.isNew ? 0.5 : 0.85), 0.3 + 0.35 * Math.exp(-age * 2), 0.3, 0.16);
                if (age < 1.2) sp(this.glow, c.x, h + 0.08, c.z, 0.35, rgb(col, 0.9 * Math.exp(-age * 3)), 1, 0);
            }
            sp(this.glow, 0, 0.3, 0, 3.5, rgb(C.gold, 0.08 + 0.12 * M.seg(t, a1, a1 + 1)), 1, 0);
            R.draw(this.b, cam, { additive: false, depth: true });
            R.draw(this.glow, cam);

            chrome(g, ctx, t, 'BOCCHERINI, COMPLETE');
            T(g, `All ${B.titles.length} Boccherini quartets.`, 540, cb + 235, { size: 64, weight: 800, ...enter(t, 0.2) });
            if (t < a1) T(g, `${lit} of ${B.titles.length} · ${MONTH[dateOf(D.year, Math.min(364, Math.floor(day))).getMonth()]}`, 540, cb + 295, { size: 32, weight: 600, font: 'Inter', alpha: 0.8 * M.seg(t, 0.5, 1.1) });
            else T(g, `Finished ${shortDate(isoOf(D.year, B.done))}.`, 540, cb + 295, { size: 32, weight: 600, font: 'Inter', color: C.gold, ...enter(t, a1) });
            const nw = B.isNew.reduce((a, b) => a + b, 0);
            scrim(g, 540, cb + 1185, 420, 100, 0.75 * M.seg(t, a1, a1 + 0.6));
            legend(g, ctx, t - (a1 + 0.4) + 0.8, cb + 1130, [[`${nw} new to me`, NEW], [`${B.titles.length - nw} returning`, OLD]]);
            T(g, 'Many read from manuscripts.', 540, cb + 1195, { size: 30, weight: 600, font: 'Inter', ...enter(t, a1 + 0.9) });
            T(g, 'Some likely unplayed in modern times.', 540, cb + 1240, { size: 30, weight: 500, font: 'Inter', ...enter(t, a1 + 1.2), alpha: 0.8 * M.seg(t, a1 + 1.2, a1 + 1.8) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ New faces: last year's people are already here; each new one flies
    // in on the day you first played together.
    list.push({
        id: 'new-people', name: 'New faces', dur: 9, still: 8.6,
        init(ctx) {
            const P = ctx.D.people;
            const order = P.map((p, i) => i).sort((a, b) => (P[a].isNew - P[b].isNew) || (P[a].first - P[b].first) || a - b);
            const c = 300 / Math.sqrt(P.length);
            this.seeds = order.map((i, k) => ({ ...P[i], r: c * Math.sqrt(k + 0.5), th: k * 2.39996 }));
            this.byMonth = new Array(12).fill(0);
            for (const p of P) if (p.isNew) this.byMonth[dateOf(ctx.D.year, p.first).getMonth()]++;
            this.b = ctx.R.batch('sprite', P.length * 2 + 16); this.s = ctx.R.batch('seg', P.length + 16);
        },
        // A soft low chord as the returning faces appear; a high chime as each
        // newcomer lands.
        sound() {
            const a0 = 1.0, a1 = 6.6;
            const ev = this.seeds.filter(s => s.isNew).map((s, i) => ({ kind: 'chime', t: a0 + (a1 - a0) * s.first / 366 + 1.0, c: 2 + Math.floor(M.hash(i * 4.3) * 4), g: 0.035, dur: 1.2, pan: Math.cos(s.th) * 0.6 }));
            return [...[-3, -2, -1].map((c, i) => ({ kind: 'pluck', t: 0.35 + i * 0.07, c, g: 0.16 })), ...Sound.thin(ev, 0.07)];
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g;
            begin(ctx, t, ACT.people, 0.8);
            const cx = 540, cy = cb + 710, a0 = 1.0, a1 = 6.6, day = replay(t, a0, a1), rot = t * 0.04;
            const fly = 1.0, months = new Array(12).fill(0);
            this.b.reset(); this.s.reset();
            let arrived = 0;
            const at = (s, k) => {
                const r = M.mix(1000, s.r, M.outCubic(k)), th = s.th + rot + 2.6 * (1 - M.outCubic(k));
                return [cx + r * Math.cos(th), cy + r * Math.sin(th)];
            };
            for (const s of this.seeds) {
                if (!s.isNew) {
                    const e = M.seg(t, 0.3, 1.0), [x, y] = at(s, 1);
                    sp(this.b, x, y, 0, 9, rgb(OLD, 0.55 * e), 1, 1, 1, 0.3);
                    continue;
                }
                const ti = a0 + (a1 - a0) * s.first / 366, k = M.seg(t, ti, ti + fly);
                if (k <= 0) continue;
                const [x, y] = at(s, k);
                if (k < 1) {
                    const [px, py] = at(s, Math.max(0, k - 0.12));
                    this.s.push(px, py, 0, 3, x, y, 0, 0, ...rgb(NEW, 1.2 * (1 - k)), 1);
                    sp(this.b, x, y, 0, 9, rgb(NEW, 1.6), 1, 1, 1, 0.4);
                    continue;
                }
                arrived++; months[dateOf(D.year, s.first).getMonth()]++;
                const age = t - ti - fly;
                sp(this.b, x, y, 0, 9, rgb(NEW, 0.9 + 2.5 * Math.exp(-age * 5)), 1, 1, 1, 0.4);
                if (age < 0.8) sp(this.b, x, y, 0, 12 + age * 60, rgb(NEW, 0.9 * (1 - age / 0.8)), 1, 2, 1, 0.12);
            }
            // New people per month, filling as they land.
            const mx = Math.max(...this.byMonth), bx = (m) => 182 + m * 65, base = cb + 1180;
            months.forEach((v, m) => { if (v) this.s.push(bx(m), base, 0, 30, bx(m), base - 4 - 96 * v / mx, 0, 0, ...rgb(NEW, v === mx ? 1.4 : 0.7), 1); });
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'NEW FACES');
            T(g, String(arrived), 540, cb + 300, { size: 150, weight: 800, glow: 'rgba(255,107,157,.6)', ...enter(t, 0.3) });
            if (t < a1 + fly) monthTicker(g, ctx, day, cb + 355, M.seg(t, 0.6, 1));
            else T(g, `new to me, of ${D.totals.people} this year`, 540, cb + 355, { size: 32, weight: 600, font: 'Inter', ...enter(t, a1 + fly), alpha: 0.85 * M.seg(t, a1 + fly, a1 + fly + 0.6) });
            MON.forEach((m, i) => T(g, m[0], bx(i), base + 34, { size: 26, weight: 600, font: 'Inter', alpha: 0.55 * M.seg(t, 0.4, 1) }));
            const top = this.byMonth.indexOf(mx);
            if (months[top] === mx) T(g, `${mx} in ${MONTH[top]}`, bx(top), base - 116, { size: 26, weight: 700, font: 'Inter', ...enter(t, a1 + fly) });
            legend(g, ctx, t - (a1 + fly + 0.4) + 0.8, cb + 1262, [['new to me', NEW], [`${D.totals.people - D.totals.newPeople} returning`, OLD]]);
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ The long tail: who and what you played, ranked. Plotted plainly it's a
    // spike and a flat tail; the axes then turn logarithmic and the musicians
    // straighten into a line of slope −1, Zipf's law.
    list.push({
        id: 'long-tail', name: 'Long tail', dur: 10, still: 9.6,
        init(ctx) {
            const D = ctx.D;
            this.series = [
                { ns: D.people.map(p => p.n), col: C.pink, label: 'musicians' },
                { ns: D.composers.map(c => c.n), col: C.gold, label: 'composers' },
            ];
            this.maxR = Math.max(...this.series.map(s => s.ns.length));
            this.maxN = Math.max(...this.series.flatMap(s => s.ns));
            this.fit = zipf(this.series[0].ns, 10);
            const P = this.series[0].ns, tot = P.reduce((a, b) => a + b);
            let acc = 0; this.half = P.findIndex(n => (acc += n) >= tot / 2) + 1;
            this.b = ctx.R.batch('sprite', this.maxR * 2 + 8); this.s = ctx.R.batch('seg', 256);
        },
        // The dots pluck in from the top rank down, high to low; a swell as the axes
        // turn logarithmic, and a chime as the fitted line draws.
        sound() {
            const ev = [];
            this.series.forEach((S, si) => S.ns.forEach((n, i) => ev.push({ kind: 'pluck', t: 0.5 + 1.6 * (i / S.ns.length) + si * 0.3, c: Math.round(6 * Math.log(n) / Math.log(this.maxN)) - (si ? 1 : 2), g: si ? 0.14 : 0.1, pan: -0.6 + 1.2 * i / S.ns.length, lane: si })));
            return [...Sound.thin(ev, 0.05), { kind: 'swell', t: 3.0, f: 164.81, dur: 2.4, g: 0.04, from: 400, to: 1800 }, { kind: 'swell', t: 3.0, f: 246.94, dur: 2.4, g: 0.03, from: 400, to: 1800 },
                { kind: 'chime', t: 5.5, c: 2, g: 0.05, dur: 1.6 }, { kind: 'chime', t: 6.4, c: 3, g: 0.06, dur: 2 }];
        },
        render(t, ctx) {
            const { R, cb } = ctx, g = R.g;
            begin(ctx, t, ACT.people, 0.8);
            const x0 = 150, x1 = 960, y0 = cb + 1010, y1 = cb + 430;
            const k = M.inOutCubic(M.seg(t, 3.0, 5.0));
            const LX = (r) => M.mix((r - 1) / (this.maxR - 1), Math.log(r) / Math.log(this.maxR), k);
            const LY = (n) => M.mix(n / this.maxN, Math.log(n) / Math.log(this.maxN), k);
            const P = (r, n) => [M.mix(x0, x1, LX(r)), M.mix(y0, y1, LY(n))];
            this.b.reset(); this.s.reset();
            this.s.push(x0 - 20, y0 + 20, 0, 2, x1 + 20, y0 + 20, 0, 0, ...rgb(C.cream, 0.35), 1);
            this.s.push(x0 - 20, y0 + 20, 0, 2, x0 - 20, y1 - 20, 0, 0, ...rgb(C.cream, 0.35), 1);
            this.series.forEach((S, si) => S.ns.forEach((n, i) => {
                const ti = 0.5 + 1.6 * (i / S.ns.length) + si * 0.3, a = M.seg(t, ti, ti + 0.4);
                if (a <= 0) return;
                const [x, y] = P(i + 1, n);
                sp(this.b, x, y, 0, si ? 8 : 6.5, rgb(S.col, (si ? 1.1 : 0.9) + 2 * Math.exp(-(t - ti) * 5)), 1, 1, 1, 0.4);
            }));
            const f = this.fit, fa = M.seg(t, 5.4, 6.4);
            if (fa > 0) for (let i = 0; i < 40; i++) {
                if (i % 2) continue;
                const r0 = Math.exp(Math.log(f.r1) * i / 40), r1 = Math.exp(Math.log(f.r1) * Math.min(i + 1, 40 * fa) / 40);
                if (r1 <= r0) continue;
                const [ax, ay] = P(r0, f.at(r0)), [bx, by] = P(r1, f.at(r1));
                this.s.push(ax, ay, 0, 3, bx, by, 0, 0, ...rgb(C.cream, 1.1), 1);
            }
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'THE LONG TAIL');
            const ticks = (vals, lin, log, alpha) => vals.forEach(v => { const q = k < 0.5 ? lin(v) : log(v); if (q) T(g, q.s, q.x, q.y, { size: 26, weight: 600, font: 'Inter', align: q.align, alpha: alpha * Math.abs(1 - 2 * k) }); });
            const a = 0.6 * M.seg(t, 0.4, 1);
            ticks([1, 10, 100, 400], (v) => v === 1 || v === 10 ? null : { s: String(v), x: x0 - 34, y: P(1, v)[1] + 8, align: 'right' },
                (v) => v > this.maxN ? null : { s: String(v), x: x0 - 34, y: P(1, v)[1] + 8, align: 'right' }, a);
            ticks([1, 10, 100], (v) => v === 10 ? null : { s: `#${v}`, x: P(v, 1)[0], y: y0 + 56, align: 'center' },
                (v) => ({ s: `#${v}`, x: P(v, 1)[0], y: y0 + 56, align: 'center' }), a);
            T(g, k < 0.5 ? 'Plotted plainly:' : 'On log scales:', 540, cb + 240, { size: 56, weight: 800, alpha: M.seg(t, 0.2, 0.6) * Math.abs(1 - 2 * k) });
            T(g, k < 0.5 ? 'a few, then a long tail.' : 'nearly a straight line.', 540, cb + 300, { size: 32, weight: 500, font: 'Inter', alpha: 0.8 * M.seg(t, 0.4, 0.9) * Math.abs(1 - 2 * k) });
            T(g, 'pieces', x0 - 34, y1 - 46, { size: 26, weight: 600, font: 'Inter', align: 'left', alpha: a });
            T(g, 'rank', x1, y0 + 92, { size: 26, weight: 600, font: 'Inter', align: 'right', alpha: a });
            legend(g, ctx, t - 1.2, cb + 1150, this.series.map(S => [S.label, S.col]));
            T(g, `Musicians follow Zipf’s law: slope ${f.slope.toFixed(1).replace('-', '−')}.`, 540, cb + 1210, { size: 30, weight: 600, font: 'Inter', ...enter(t, 6.4) });
            T(g, `${this.half} people filled half the seats beside me.`, 540, cb + 1252, { size: 26, weight: 500, font: 'Inter', ...enter(t, 6.8), alpha: 0.75 * M.seg(t, 6.8, 7.4) });
            R.end({ time: t, bloom: 0.9 });
        },
    });

    // ─ The summer: every month of the log swept left to right, with the
    // record line ratcheting up until July and August blow through it.
    list.push({
        id: 'summer', name: 'Summer', dur: 10, still: 9.6,
        init(ctx) { this.s = ctx.R.batch('seg', ctx.D.monthsAll.length + 64); this.b = ctx.R.batch('sprite', 64); },
        // A note per month as the bars sweep, higher for bigger months, with a chime
        // each time a record falls; the streak runs up the scale day by day.
        sound(ctx) {
            const D = ctx.D, A = D.monthsAll, N = A.length, max = Math.max(...A.map(a => a.n)), a0 = 0.6, a1 = 5.6, ev = [];
            let rec = 0;
            A.forEach((a, i) => {
                const t = a0 + (a1 - a0) * (i + 0.6) / (N + 4);
                if (a.n) ev.push({ kind: 'pluck', t, n: Math.round(9 * a.n / max) - 3, g: 0.08 + 0.18 * a.n / max, pan: -0.7 + 1.4 * i / N, lane: 0 });
                if (a.n > rec) { rec = a.n; if (i > 0) ev.push({ kind: 'chime', t: t + 0.05, c: 3 + (a.y === D.year ? 1 : 0), g: 0.05, dur: 1.4, lane: 1 }); }
            });
            const run = D.streak.length;
            for (let j = 0; j < run; j++) ev.push({ kind: 'pluck', t: a1 + 0.65 + j * 0.05, n: j % 15 - 4, g: 0.16, pan: -0.5 + j / run, lane: 2 });
            return Sound.thin(ev, 0.035);
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, A = D.monthsAll, N = A.length, max = Math.max(...A.map(a => a.n));
            begin(ctx, t, ACT.year, 0.7);
            const x0 = 90, x1 = 990, base = cb + 880, Hh = 430, a0 = 0.6, a1 = 5.6;
            const X = (i) => x0 + (i + 0.5) * (x1 - x0) / N, Y = (n) => base - Hh * n / max;
            const sweep = (N + 4) * M.seg(t, a0, a1);
            this.s.reset(); this.b.reset();
            let rec = 0, recAt = -1, recT = -9;
            A.forEach((a, i) => {
                const k = M.outCubic(M.clamp(sweep - i, 0, 1));
                if (k <= 0) return;
                const cur = a.y === D.year, summer = cur && (a.m === 6 || a.m === 7);
                if (k >= 1 && a.n > rec) { rec = a.n; recAt = i; recT = a0 + (a1 - a0) * (i + 1) / (N + 4); }
                if (a.n) this.s.push(X(i), base, 0, 5, X(i), base - Hh * a.n / max * k, 0, 0, ...rgb(summer ? C.gold : cur ? C.pink : C.violet, summer ? 1.3 : cur ? 0.85 : 0.5), 1);
            });
            if (recAt >= 0) {
                const age = t - recT, y = Y(rec);
                this.s.push(x0, y, 0, 2, x1, y, 0, 0, ...rgb(C.cream, 0.45 + 1.5 * Math.exp(-age * 4)), 1);
                sp(this.b, X(recAt), y, 0, 40 + 60 * M.seg(age, 0, 0.5), rgb(C.gold, 1.4 * Math.exp(-age * 3)), 1, 0);
            }
            this.s.push(x0 - 10, base + 6, 0, 2, x1 + 10, base + 6, 0, 0, ...rgb(C.cream, 0.3), 1);
            // The streak, day by day.
            const [ss] = [D.streak.start].map(s => { const [y, m, d] = s.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(D.year, 0, 1)) / 864e5); });
            const run = D.daily.slice(ss, ss + D.streak.length), rmax = Math.max(...run), sb = cb + 1100;
            run.forEach((n, j) => {
                const k = M.outBack(M.seg(t, a1 + 0.6 + j * 0.05, a1 + 1.0 + j * 0.05));
                const x = 540 + (j - (run.length - 1) / 2) * 30;
                if (k > 0) this.s.push(x, sb, 0, 16, x, sb - 6 - 74 * n / rmax * k, 0, 0, ...rgb(C.gold, 0.9), 1);
            });
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'THE SUMMER');
            T(g, 'My biggest summer yet.', 540, cb + 240, { size: 60, weight: 800, ...enter(t, 0.2) });
            T(g, 'July and August: my two biggest months ever.', 540, cb + 298, { size: 30, weight: 500, font: 'Inter', ...enter(t, 0.5), alpha: 0.8 * M.seg(t, 0.5, 1.1) });
            if (recAt >= 0) T(g, `record ${rec}`, x0, Y(rec) - 12, { size: 26, weight: 700, font: 'Inter', align: 'left', alpha: 0.8 * M.seg(t, a0, a0 + 0.4) });
            A.forEach((a, i) => { if (a.m === 0 || (i === 0 && a.m < 6)) T(g, `’${String(a.y).slice(2)}`, X(i), base + 42, { size: 26, weight: a.y === D.year ? 800 : 600, font: 'Inter', alpha: (a.y === D.year ? 0.9 : 0.5) * M.seg(t, 0.3, 0.9) }); });
            const tops = A.map((a, i) => ({ ...a, i })).filter(a => a.y === D.year).sort((p, q) => q.n - p.n).slice(0, 2);
            tops.forEach((a, j) => T(g, `${MONTH[a.m]} · ${a.n}`, X(a.i) - 16, Y(a.n) + 10, { size: 28, weight: 700, font: 'Inter', align: 'right', ...enter(t, a1 + 0.2 + j * 0.15) }));
            T(g, `${D.streak.length}-day streak · ${shortDate(D.streak.start)} – ${shortDate(D.streak.end)}`, 540, cb + 1170, { size: 34, weight: 700, font: 'Inter', ...enter(t, a1 + 0.8) });
            T(g, `${D.streak.pieces} pieces in ${D.streak.places} places`, 540, cb + 1220, { size: 30, weight: 500, font: 'Inter', ...enter(t, a1 + 1.1), alpha: 0.8 * M.seg(t, a1 + 1.1, a1 + 1.7) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // ─ Musical guests: a house draws itself, a window lights for each
    // musician who stayed, and the gauges show what that did to your seat.
    list.push({
        id: 'house', name: 'Musical guests', dur: 9, still: 8.6,
        init(ctx) { this.s = ctx.R.batch('seg', 96); this.b = ctx.R.batch('sprite', 64); },
        // A swell while the house draws; a note per window as it lights, high for a
        // violinist and low for the violist; then the two lines answer in kind, and
        // the gauges rise.
        sound(ctx) {
            const G = ctx.D.house.guests, ev = [{ kind: 'swell', t: 0.3, f: 146.83, dur: 2.2, g: 0.035, from: 400, to: 1200 }];
            G.forEach((p, i) => ev.push({ kind: 'pluck', t: 2.1 + i * 0.3, c: p.inst === 'viola' ? -2 : 2 + (i % 2), g: 0.22, pan: -0.6 + 1.2 * i / Math.max(1, G.length - 1) }));
            ev.push({ kind: 'pluck', t: 3.8, c: -3, g: 0.26 }, { kind: 'pluck', t: 3.95, c: -2, g: 0.2 });
            if (G.some(p => p.inst === 'viola')) ev.push({ kind: 'pluck', t: 4.1, c: 3, g: 0.22 }, { kind: 'pluck', t: 4.22, c: 4, g: 0.18 });
            [0, 1].forEach(j => [0, 1, 2].forEach(k => ev.push({ kind: 'chime', t: 4.5 + j * 0.3 + k * 0.35, c: (j ? -1 : 1) + k, g: 0.035, dur: 1.2, pan: j ? 0.4 : -0.4 })));
            return ev;
        },
        render(t, ctx) {
            const { R, cb, D } = ctx, g = R.g, H = D.house, G = H.guests;
            begin(ctx, t, ACT.seats, 0.7);
            this.s.reset(); this.b.reset();
            const L = 115, Rt = 965, top = cb + 560, bot = cb + 900, apex = [540, cb + 405];
            const draw = M.inOutCubic(M.seg(t, 0.3, 1.8)), line = rgb(C.cream, 0.8);
            const path = [[L, bot], [L, top], apex, [Rt, top], [Rt, bot], [L, bot]];
            const lens = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), total = lens.reduce((a, b) => a + b);
            let left = draw * total;
            path.slice(1).forEach((p, i) => {
                const q = path[i], k = M.clamp(left / lens[i]); left -= lens[i];
                if (k > 0) this.s.push(q[0], q[1], 0, 4, M.mix(q[0], p[0], k), M.mix(q[1], p[1], k), 0, 0, ...line, 1);
            });
            // Chimney, and smoke that never stops.
            const cx0 = 790, cx1 = 840, roofY = (x) => M.mix(apex[1], top, (x - 540) / (Rt - 540));
            const ch = M.seg(t, 1.6, 2.0);
            if (ch > 0) {
                this.s.push(cx0, roofY(cx0), 0, 4, cx0, M.mix(roofY(cx0), cb + 430, ch), 0, 0, ...line, 1);
                this.s.push(cx1, roofY(cx1), 0, 4, cx1, M.mix(roofY(cx1), cb + 430, ch), 0, 0, ...line, 1);
                if (ch >= 1) this.s.push(cx0, cb + 430, 0, 4, cx1, cb + 430, 0, 0, ...line, 1);
            }
            for (let i = 0; i < 10; i++) {
                const u = ((t - 2) * 0.22 + i / 10) % 1;
                if (t < 2 || u < 0) continue;
                const x = 815 + Math.sin(u * 5 + i) * 18 + u * 70, y = cb + 420 - u * 140;
                sp(this.b, x, y, 0, 18 + 40 * u, rgb(C.mute, 0.35 * (1 - u) * M.seg(t, 2, 2.6)), 1, 0);
            }
            // A window per guest.
            const wx = (i) => 540 + (i - (G.length - 1) / 2) * 168, wy = cb + 650, ww = 46, wh = 54;
            G.forEach((p, i) => {
                const on = M.seg(t, 2.1 + i * 0.3, 2.4 + i * 0.3), flick = on * (0.85 + 0.15 * Math.sin(t * 9 + i * 2.1) * Math.sin(t * 3.3 + i));
                const x = wx(i), c = rgb(C.cream, 0.6);
                for (const [ax, ay, bx, by] of [[x - ww, wy - wh, x + ww, wy - wh], [x + ww, wy - wh, x + ww, wy + wh], [x + ww, wy + wh, x - ww, wy + wh], [x - ww, wy + wh, x - ww, wy - wh], [x, wy - wh, x, wy + wh], [x - ww, wy, x + ww, wy]])
                    if (draw >= 1) this.s.push(ax, ay, 0, 2.5, bx, by, 0, 0, ...c, 1);
                if (on > 0) { sp(this.b, x, wy, 0, 66, rgb(C.gold, 0.28 * flick), 1, 1, 1, 0, 0.85); sp(this.b, x, wy, 0, 110, rgb(C.coral, 0.12 * flick), 1, 0); }
            });
            // Viola share with the violinists, and with no guest at all.
            const gy = cb + 1040, share = [H.violinists.viola / H.violinists.pieces, H.without.viola / H.without.pieces];
            share.forEach((s, j) => {
                const x = 540 + (j ? 170 : -170), k = s * M.outCubic(M.seg(t, 4.4 + j * 0.3, 5.8 + j * 0.3));
                sp(this.b, x, gy, 0, 78, rgb(C.cyan, j ? 0.55 : 1.1), 1, 2, k, 0.18);
            });
            R.draw(this.s, R.camera2D()); R.draw(this.b, R.camera2D());

            chrome(g, ctx, t, 'MUSICAL GUESTS');
            T(g, 'Guests moved in.', 540, cb + 235, { size: 60, weight: 800, ...enter(t, 0.2) });
            T(g, 'Violinists sent me to viola.', 540, cb + 293, { size: 36, weight: 700, color: C.cyan, ...enter(t, 3.8) });
            if (G.some(p => p.inst === 'viola'))
                T(g, 'The violist sent me back to violin.', 540, cb + 340, { size: 30, weight: 600, color: C.pink, ...enter(t, 4.1) });
            G.forEach((p, i) => {
                const e = enter(t, 2.3 + i * 0.3), name = ctx.name(p.i, G.map(q => q.i)), x = wx(i), badge = name && ctx.initials;
                const by = wy + wh + (badge ? 100 : 88);
                if (badge) monogram(g, name, x, wy + wh + 36 + e.rise, e.alpha, 26);
                else if (name) T(g, name, x, wy + wh + 40, { size: 26, weight: 700, font: 'Inter', ...e });
                T(g, `${p.n} pieces`, x, wy + wh + (badge ? 86 : 72), { size: 26, weight: 500, font: 'Inter', ...e, alpha: e.alpha * 0.75 });
                // Your seat with them: 1st violin, 2nd violin, viola, left to right.
                let x0 = x - 60;
                g.save(); g.globalAlpha = e.alpha;
                for (const seat of ['V1', 'V2', 'VA']) {
                    const w = 120 * p.seats[seat] / p.n;
                    if (w > 0) { g.fillStyle = PART[seat]; g.fillRect(x0, by + e.rise, Math.max(0, w - 2), 8); }
                    x0 += w;
                }
                g.restore();
                const va = p.seats.VA;
                T(g, va ? `${va} on viola` : 'all violin', x, by + 40, { size: 26, weight: 600, font: 'Inter', color: va ? C.cyan : C.pink, ...e });
            });
            share.forEach((s, j) => {
                const x = 540 + (j ? 170 : -170), e = enter(t, 4.4 + j * 0.3);
                T(g, pct(s * M.outCubic(M.seg(t, 4.4 + j * 0.3, 5.8 + j * 0.3))), x, gy + 14, { size: 40, weight: 800, ...e });
                T(g, j ? 'viola, no guests' : 'viola, with violinists', x, gy + 112, { size: 26, weight: 600, font: 'Inter', ...e, alpha: e.alpha * 0.8 });
            });
            T(g, `${H.pieces} pieces with them · ${pct(H.pieces / D.totals.pieces)} of my year`, 540, cb + 1225, { size: 28, weight: 500, font: 'Inter', ...enter(t, 6.0), alpha: 0.75 * M.seg(t, 6.0, 6.6) });
            R.end({ time: t, bloom: 1.0 });
        },
    });

    // Least squares on log n against log rank, over the ranks with at least `min`.
    function zipf(ns, min) {
        const pts = ns.map((n, i) => [Math.log(i + 1), Math.log(n)]).filter((_, i) => ns[i] >= min), N = pts.length;
        const mx = pts.reduce((a, p) => a + p[0], 0) / N, my = pts.reduce((a, p) => a + p[1], 0) / N;
        let sxy = 0, sxx = 0;
        for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
        const slope = sxy / sxx;
        return { slope, r1: N, at: (r) => Math.exp(my + slope * (Math.log(r) - mx)) };
    }
    // Standard normal CDF (Abramowitz & Stegun 7.1.26).
    function Phi(z) {
        const x = Math.abs(z) / Math.SQRT2, u = 1 / (1 + 0.3275911 * x);
        const erf = 1 - (((((1.061405429 * u - 1.453152027) * u) + 1.421413741) * u - 0.284496736) * u + 0.254829592) * u * Math.exp(-x * x);
        return 0.5 * (1 + Math.sign(z) * erf);
    }

    // Points inside the glyphs of `s`, centred on the origin.
    function sampleText(s, size, step) {
        const c = document.createElement('canvas'); c.width = 1080; c.height = Math.ceil(size * 1.3);
        const g = c.getContext('2d');
        g.font = `800 ${size}px Manrope, "Helvetica Neue", system-ui, sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
        g.fillText(s, c.width / 2, c.height / 2);
        const px = g.getImageData(0, 0, c.width, c.height).data, out = [];
        for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) {
            if (px[(y * c.width + x) * 4 + 3] > 128) out.push(x - c.width / 2 + (M.hash(x * 9.1 + y) - .5) * step, y - c.height / 2 + (M.hash(y * 3.3 + x) - .5) * step);
        }
        return out;
    }

    // Slides are defined above in whatever order reads best in code; the config
    // says which play, in what order.
    const deck = CFG.order.map(id => {
        const sl = list.find(s => s.id === id);
        if (!sl) throw new Error(`deck.config.js: no slide "${id}"`);
        return sl;
    });
    // Each slide opens on a low fifth; across the parts of the year the roots
    // walk I–IV–V–vi and home again.
    const ACT_ROOT = { year: 196.0, music: 130.81, seats: 146.83, people: 164.81, feats: 196.0 };
    const ACT_OF = {
        title: 'year', pieces: 'year', days: 'year', gaps: 'year', summer: 'year', clock: 'year',
        composers: 'music', works: 'music', seat: 'seats', viola: 'seats', house: 'seats',
        network: 'people', 'new-people': 'people', 'long-tail': 'people',
        cycles: 'feats', haydn: 'feats', 'haydn-circle': 'feats', boccherini: 'feats', 'boccherini-circle': 'feats', outro: 'year',
    };
    for (const sl of deck) sl.root = ACT_ROOT[ACT_OF[sl.id] ?? 'year'];
    // A paced slide plays to a shorter length: every timing inside it scales
    // together, and sound reads .pace too.
    for (const sl of deck) {
        const dur = CFG.pace?.[sl.id];
        if (!dur || sl.pace) continue;
        const k = sl.dur / dur, render = sl.render;
        sl.pace = k; sl.dur = dur; sl.still = sl.still / k;
        sl.render = function (t, ctx) { return render.call(this, t * k, ctx); };
    }

    return { list: deck, C };
})();
