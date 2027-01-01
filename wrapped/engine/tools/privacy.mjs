// @ts-check
// node wrapped/engine/tools/privacy.mjs [--staged | file...]: fails if a real name
// appears in a file git would track under wrapped/, in the staged copy of each
// staged file under wrapped/ (the pre-commit hook), or in the files given.
//
// The names come from the alias tables and from each deck's private/ folder,
// both gitignored. With neither present (CI, a fresh clone) there is nothing
// to scan against, so this is a local check; it says so rather than passing.
// A line that must keep a flagged word (a composer who shares a surname)
// carries `privacy-scan: ok`, which names nobody. Vendored *.min.js builds
// are skipped: they are third-party files copied verbatim, and one of them
// lists ID3 genres.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OK = 'privacy-scan: ok';
const letter = '[\\p{L}\\p{N}_]';
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Full names are matched as phrases, ignoring case; each capitalised word of
 * three letters or more is matched on its own, with its case, since a first
 * name alone identifies someone in a small circle.
 * @param {string[]} names
 * @returns {RegExp | null}
 */
export function namePattern(names) {
    const phrases = new Set(), words = new Set();
    for (const n of names) {
        const parts = n.trim().split(/[\s.]+/).filter(Boolean);
        if (parts.length > 1) phrases.add(parts.map(escape).join('\\s+'));
        for (const w of parts) if (w.length >= 3 && /^\p{Lu}/u.test(w)) words.add(escape(w));
    }
    if (!phrases.size && !words.size) return null;
    const alt = [...[...phrases].map(p => `(?i:${p})`), ...words].join('|');
    return new RegExp(`(?<!${letter})(?:${alt})(?!${letter})`, 'gu');
}

/**
 * @param {string} text
 * @param {RegExp} pattern from namePattern
 * @returns {{ line: number, match: string }[]}
 */
export function findNames(text, pattern) {
    const hits = [];
    text.split('\n').forEach((line, i) => {
        if (line.includes(OK)) return;
        for (const m of line.matchAll(pattern)) hits.push({ line: i + 1, match: m[0] });
    });
    return hits;
}

/** @param {string} privateDir */
function deckNames(privateDir) {
    const names = [];
    const data = join(privateDir, 'data.js');
    if (existsSync(data)) {
        const js = readFileSync(data, 'utf8');
        const D = JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('}') + 1));
        for (const p of D.people ?? []) names.push(p.name);
    }
    const house = join(privateDir, 'house.json');
    if (existsSync(house)) for (const [first] of JSON.parse(readFileSync(house, 'utf8'))) names.push(first);
    return names;
}

/** @param {string} dir */
function privateDirs(dir) {
    const out = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory() || e.name === 'node_modules' || e.name === 'figma') continue;
        const p = join(dir, e.name);
        if (e.name === 'private') out.push(p); else out.push(...privateDirs(p));
    }
    return out;
}

async function main() {
    const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
    const { readNameTables, warnIfStub } = await import(pathToFileURL(join(root, 'scripts/lib/cli.mjs')).href);
    // A fresh clone has no src/aliases.js, so the import throws: no alias names, not a hit.
    let tables = { aliases: {}, abbreviations: {} };
    try { tables = await readNameTables(); warnIfStub(tables); } catch { /* scan with the decks' names alone */ }
    const names = [
        ...Object.keys(tables.aliases),
        ...Object.values(tables.aliases).flatMap(e => [e.upper, e.cello]).filter(Boolean),
        ...Object.values(tables.abbreviations),
        ...privateDirs(join(root, 'wrapped')).flatMap(deckNames),
    ];
    const pattern = namePattern(names);
    if (!pattern) { console.error('privacy: no names to scan against (no alias tables, no private/ data).'); process.exit(2); }

    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'buffer', maxBuffer: 1 << 28 });
    const staged = process.argv[2] === '--staged';
    const files = staged ? git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '--', 'wrapped').toString().split('\n').filter(Boolean)
        : process.argv.length > 2 ? process.argv.slice(2)
        : git('ls-files', '--cached', '--others', '--exclude-standard', '--', 'wrapped').toString().split('\n').filter(Boolean);
    let bad = 0;
    for (const f of files) {
        // Skip vendored builds, and tracked files deleted in the working tree.
        if (f.endsWith('.min.js') || (!staged && !existsSync(resolve(root, f)))) continue;
        const buf = staged ? git('show', `:${f}`) : readFileSync(resolve(root, f));
        if (buf.includes(0)) continue;
        for (const h of findNames(buf.toString('utf8'), pattern)) { console.log(`${f}:${h.line}: ${h.match}`); bad++; }
    }
    console.log(`privacy: ${files.length} files, ${names.length} names, ${bad} hits`);
    process.exit(bad ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
