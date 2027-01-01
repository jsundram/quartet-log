#!/usr/bin/env node
// Writes data.js for the 2026 deck from the raw sheet, through the app's own
// processed view, so every number on a slide is one the app would also show.
// Its inputs and output hold real names, so all three live in private/, which
// is gitignored: the house guests (house.json), the sheet and data.js.
//
// Usage: node wrapped/decks/chamber-2026/build_data.mjs [path/to/data-raw.csv] [year] [out.js]

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadViews } from '../../../scripts/lib/views.mjs';
import { readNameTables } from '../../../scripts/lib/cli.mjs';
import { peopleKeysFor, computeAggregateStats, longestRunInfo, wholeTitle } from '../../../src/dataProcessor.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const csvPath = process.argv[2] ?? resolve(HERE, '../../../archive/data-raw.csv');
await import('./deck.config.js');
const YEAR = Number(process.argv[3] ?? globalThis.WRAPPED_CONFIG.year);
const PRIVATE = resolve(HERE, 'private');
const outPath = process.argv[4] ?? resolve(PRIVATE, 'data.js');
if (globalThis.WRAPPED_CONFIG.frozen && outPath === resolve(PRIVATE, 'data.js')) {
    console.error('This deck is frozen: private/data.js is what the posted files were made from. Give another output path.');
    process.exit(1);
}

const views = loadViews(csvPath, await readNameTables());
const catalog = JSON.parse(readFileSync(resolve(HERE, '../../../static/data/all_works.json'), 'utf8'));
const all = views.processed;
const inYear = (r, y = YEAR) => r.timestamp?.getFullYear() === y;
const rows = all.filter(r => inYear(r));
const jan1 = new Date(YEAR, 0, 1);
const dayOf = (ts) => Math.round((Date.UTC(ts.getFullYear(), ts.getMonth(), ts.getDate()) - Date.UTC(YEAR, 0, 1)) / 86400000);
const iso = (d) => `${YEAR}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isoDay = (n) => iso(new Date(YEAR, 0, 1 + n));

// Firsts across the whole log, so "new" means new to the log, not to the year.
const firstSeen = (keyFn) => {
    const m = new Map();
    for (const r of all) for (const k of [keyFn(r)].flat()) if (k && !m.has(k)) m.set(k, r.timestamp);
    return m;
};
const composerOf = r => r.composer.trim();
const workOf = r => `${composerOf(r)}|${r.work.title.trim()}`;
const firstComposer = firstSeen(composerOf);
const firstWork = firstSeen(workOf);
const firstPerson = firstSeen(r => peopleKeysFor(r));

// Composers and people are indexed so each piece is a few small numbers.
const count = (arr, f) => { const m = new Map(); for (const x of arr) for (const k of [f(x)].flat()) if (k) m.set(k, (m.get(k) ?? 0) + 1); return m; };
const composerCounts = [...count(rows, composerOf)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const composerIdx = new Map(composerCounts.map(([n], i) => [n, i]));
const peopleCounts = [...count(rows, r => [...new Set(peopleKeysFor(r))])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const personIdx = new Map(peopleCounts.map(([n], i) => [n, i]));
const firstInYear = (key, f) => { for (const r of rows) if ([f(r)].flat().includes(key)) return dayOf(r.timestamp); return null; };

const PARTS = ['V1', 'V2', 'VA', 'VA2'];
const pieces = rows.map(r => ({
    d: dayOf(r.timestamp),
    h: r.timestamp.getHours() + r.timestamp.getMinutes() / 60,
    c: composerIdx.get(composerOf(r)),
    p: PARTS.includes(r.part) ? r.part : 'other',
    w: workOf(r),
    who: [...new Set(peopleKeysFor(r))].map(n => personIdx.get(n)),
    newWork: firstWork.get(workOf(r)) >= jan1,
}));

const workCounts = [...count(rows, workOf)].sort((a, b) => b[1] - a[1]);
const daily = new Array(dayOf(new Date(YEAR, 11, 31)) + 1).fill(0);
for (const p of pieces) daily[p.d]++;
const days = new Set(pieces.map(p => p.d));
const run = longestRunInfo(days);
const busiest = daily.indexOf(Math.max(...daily));

// The busiest seven days, and where they happened.
let best = { start: 0, n: 0 };
for (let s = 0; s + 7 <= daily.length; s++) {
    const n = daily.slice(s, s + 7).reduce((a, b) => a + b, 0);
    if (n > best.n) best = { start: s, n };
}
const weekRows = rows.filter(r => { const d = dayOf(r.timestamp); return d >= best.start && d < best.start + 7; });
const weekPlace = [...count(weekRows, r => (r.location ?? '').trim())].sort((a, b) => b[1] - a[1])[0];

const partials = views.filled.filter(r => inYear(r) && r.work.incomplete);
const ROM = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
const num = t => /^\d+$/.test(t) ? +t : ROM[t.toUpperCase()];
let movements = 0;
for (const r of partials) {
    const t = r.work.title, spec = t.slice(t.indexOf(':', wholeTitle(r.composer, t).length) + 1);
    const mv = new Set();
    for (const tok of spec.trim().split(/\s*(?:,|&|\+|\/|\band\b)\s*/i)) {
        const m = tok.match(/^([IVX]+|\d+)\s*-\s*([IVX]+|\d+)$/i), s = tok.match(/^([IVX]+|\d+)\b/i);
        if (m && num(m[1]) && num(m[2])) for (let k = num(m[1]); k <= num(m[2]); k++) mv.add(k);
        else if (s && num(s[1]) && num(s[1]) < 10) mv.add(num(s[1]));
    }
    movements += mv.size;
}

const hours = new Array(24).fill(0);
const weekdays = new Array(7).fill(0);
for (const r of rows) { hours[r.timestamp.getHours()]++; weekdays[r.timestamp.getDay()]++; }
const months = new Array(12).fill(0);
for (const r of rows) months[r.timestamp.getMonth()]++;
const parts = {};
for (const p of pieces) parts[p.p] = (parts[p.p] ?? 0) + 1;
const violaShare = (y) => {
    const rs = all.filter(r => inYear(r, y));
    return rs.filter(r => (r.part ?? '').startsWith('VA')).length / rs.length;
};
// Complete cycles, measured against the app's catalogue of each composer's quartets.
const seatOf = (part) => (part ?? '').startsWith('VA') ? 'VA' : part;
function cycle(composer, pred = () => true) {
    const rs = rows.filter(r => composerOf(r) === composer && pred(r));
    const days = catalog[composer].map(t => { const r = rs.find(r => r.work.title.trim() === t); return r ? dayOf(r.timestamp) : null; });
    const plays = catalog[composer].map(t => rs.filter(r => r.work.title.trim() === t).map(r => dayOf(r.timestamp)));
    return { days, plays, done: days.includes(null) ? null : Math.max(...days) };
}
const haydn = { n: catalog.Haydn.length, seats: Object.fromEntries(['V1', 'V2', 'VA'].map(s => [s, cycle('Haydn', r => seatOf(r.part) === s)])) };
// Each composer tab, and how much of it was played from each seat. The two
// multi-composer tabs aren't one composer's cycle.
const cycles = Object.keys(catalog).filter(c => c !== '5+' && c !== 'MISC').map(c => {
    const rs = rows.filter(r => composerOf(r) === c);
    const seats = catalog[c].map(t => new Set(rs.filter(r => r.work.title.trim() === t).map(r => seatOf(r.part))));
    const k = (f) => seats.filter(f).length;
    return { c, n: seats.length, V1: k(s => s.has('V1')), V2: k(s => s.has('V2')), VA: k(s => s.has('VA')), any: k(s => s.size > 0) };
});
const bocRows = rows.filter(r => composerOf(r) === 'Boccherini');
const bocPeople = new Set(bocRows.flatMap(r => peopleKeysFor(r)));
const boccherini = {
    titles: catalog.Boccherini, ...cycle('Boccherini'),
    plays: catalog.Boccherini.map(t => bocRows.filter(r => r.work.title.trim() === t).length),
    isNew: catalog.Boccherini.map(t => firstWork.get(`Boccherini|${t}`) >= jan1 ? 1 : 0),
    pieces: bocRows.length,
    sessions: new Set(bocRows.map(r => dayOf(r.timestamp))).size,
    others: new Set(bocRows.map(r => r.work.title.trim()).filter(t => !catalog.Boccherini.includes(t))).size,
    people: bocPeople.size,
    newPeople: [...bocPeople].filter(k => firstPerson.get(k) >= jan1).length,
};
const years = [...new Set(all.map(r => r.timestamp.getFullYear()))].filter(y => y <= YEAR).sort();
const violaYears = years.map(y => { const rs = all.filter(r => inYear(r, y)); return { y, n: rs.length, va: rs.filter(r => seatOf(r.part) === 'VA').length }; });
// Every month of the log, so this year's can be set against every record before it.
const monthKey = (r) => r.timestamp.getFullYear() * 12 + r.timestamp.getMonth();
const m0 = monthKey(all[0]), monthsAll = Array.from({ length: YEAR * 12 + 12 - m0 }, (_, i) => ({ y: Math.floor((m0 + i) / 12), m: (m0 + i) % 12, n: 0 }));
for (const r of all) if (monthKey(r) - m0 < monthsAll.length) monthsAll[monthKey(r) - m0].n++;
const streakRows = rows.filter(r => { const d = dayOf(r.timestamp); return d >= run.start && d < run.start + run.length; });

// Musicians who stayed at the house, as [first name, instrument]; the most-played match wins.
const HOUSE = JSON.parse(readFileSync(resolve(PRIVATE, 'house.json'), 'utf8'));
const guests = HOUSE.map(([f, inst]) => ({ key: peopleCounts.find(([n]) => n.split(/\s+/)[0] === f)?.[0], inst })).filter(g => g.key);
const playedWith = (keys) => rows.filter(r => peopleKeysFor(r).some(k => keys.includes(k)));
const isViola = (r) => (r.part ?? '').startsWith('VA');
const seatCounts = (rs) => ({ V1: rs.filter(r => r.part === 'V1').length, V2: rs.filter(r => r.part === 'V2').length, VA: rs.filter(isViola).length });
const withHouse = playedWith(guests.map(g => g.key));
const withViolinists = playedWith(guests.filter(g => g.inst === 'violin').map(g => g.key));
const house = {
    guests: guests.map(g => { const rs = playedWith([g.key]); return { i: personIdx.get(g.key), inst: g.inst, n: rs.length, seats: seatCounts(rs) }; }),
    pieces: withHouse.length,
    violinists: { pieces: withViolinists.length, viola: withViolinists.filter(isViola).length },
    // "Otherwise" is the year without any guest in the room.
    without: { pieces: rows.length - withHouse.length, viola: rows.filter(isViola).length - withHouse.filter(isViola).length },
};

// Each work's seats as a bitmask, V1 1, V2 2, VA 4, VA2 8: a part is a work from one seat.
const SEAT_BIT = { V1: 1, V2: 2, VA: 4, VA2: 8 };
const workSeats = new Map();
for (const r of rows) workSeats.set(workOf(r), (workSeats.get(workOf(r)) ?? 0) | (SEAT_BIT[r.part] ?? 0));
const bits = (m) => [1, 2, 4, 8].filter(b => m & b).length;
const locations = [...count(rows, r => (r.location ?? '').trim())].sort((a, b) => b[1] - a[1]);
const agg = computeAggregateStats(rows);
const first = rows[0], last = rows[rows.length - 1];

const data = {
    year: YEAR,
    through: iso(last.timestamp),
    prevYearPieces: all.filter(r => inYear(r, YEAR - 1)).length,
    totals: {
        pieces: rows.length,
        partials: partials.length,
        movements,
        days: days.size,
        works: agg.uniquePieces,
        newWorks: new Set(pieces.filter(p => p.newWork).map(p => p.w)).size,
        parts: [...workSeats.values()].reduce((a, m) => a + bits(m), 0),
        allSeats: [...workSeats.values()].filter(m => (m & 1) && (m & 2) && (m & 12)).length,
        composers: composerCounts.length,
        people: peopleCounts.length,
        newPeople: peopleCounts.filter(([n]) => firstPerson.get(n) >= jan1).length,
        locations: locations.length,
        allTimePeople: firstPerson.size,
    },
    streak: { length: run.length, start: isoDay(run.start), end: isoDay(run.start + run.length - 1),
        pieces: streakRows.length, places: new Set(streakRows.map(r => (r.location ?? '').trim())).size },
    busiestDay: {
        date: isoDay(busiest), n: daily[busiest],
        composers: [...new Set(pieces.filter(p => p.d === busiest).map(p => composerCounts[p.c][0]))],
        works: rows.filter(r => dayOf(r.timestamp) === busiest).map(r => ({
            composer: composerOf(r), title: r.work.title, h: +(r.timestamp.getHours() + r.timestamp.getMinutes() / 60).toFixed(2),
        })),
    },
    bestWeek: { start: isoDay(best.start), n: best.n, place: weekPlace?.[0] ?? '' },
    months, hours, weekdays, daily, parts,
    viola: { prev: violaShare(YEAR - 1), now: violaShare(YEAR) }, violaYears, haydn, cycles, boccherini, monthsAll, house,
    composers: composerCounts.map(([name, n]) => ({
        name, n, first: firstInYear(name, composerOf), isNew: firstComposer.get(name) >= jan1,
    })),
    // Every distinct work, in the order it was first played this year.
    works: [...new Map(pieces.map(p => [p.w, p])).values()].map(p => ({ n: workCounts.find(([w]) => w === p.w)[1], nw: p.newWork ? 1 : 0, s: workSeats.get(p.w) })),
    topWorks: workCounts.slice(0, 8).map(([w, n]) => { const [composer, title] = w.split('|'); return { composer, title, n }; }),
    people: peopleCounts.map(([name, n]) => ({
        name, n, first: firstInYear(name, r => peopleKeysFor(r)), isNew: firstPerson.get(name) >= jan1,
    })),
    locationsTop: locations.slice(0, 5).map(([name, n]) => ({ name, n })),
    firstPiece: { date: iso(first.timestamp), composer: composerOf(first), title: first.work.title },
    lastPiece: { date: iso(last.timestamp), composer: composerOf(last), title: last.work.title },
    pieces: pieces.map(({ d, h, c, p, who, newWork }) => ({ d, h: +h.toFixed(2), c, p, who, nw: newWork ? 1 : 0 })),
};
writeFileSync(outPath,
    '// Generated by build_data.mjs. Real names: never commit.\nwindow.WRAPPED = ' + JSON.stringify(data) + ';\n');
const { pieces: _p, daily: _d, people, composers, ...summary } = data;
console.log(JSON.stringify({ ...summary, composers: composers.slice(0, 6), people: people.length }, null, 1));
