# Wrapped: refactor spec

Turn the 2026 chamber-music deck into software that a 2027 deck, or a wrapped
deck about something else entirely, can start from. Read `LEARNINGS.md` first; this
spec assumes it.

## Goals

1. **Reusable.** A new deck means new data, a new config and its own slides. The
   engine, sound, player, exporter and checks carry over unchanged.
2. **Learnings travel with the code.** `LEARNINGS.md` is the first thing a new project
   reads. The checks below enforce the lessons that can be enforced.
3. **Regeneratable.** One command rebuilds every output of a posted deck from frozen
   inputs, byte-for-byte where the encoder allows.

**Not goals:** a general slide framework, a GUI editor, or server hosting. The deck
stays one static page that opens from disk.

## Where 2026 stands

| Part | File | State |
|---|---|---|
| Renderer (WebGL, bloom, tone map, particles, boxes, sprites) | `2026/engine.js` | generic already |
| Synth (pluck, chime, swell, whoosh, room, offline render) | `2026/sound.js` | generic, except the two quotes at the bottom |
| Player and exporter (preview, scrub, PNG, MP4, Instagram card) | `2026/app.js` | mostly generic; the name rules are domain-specific |
| Slides | `2026/slides.js` | domain-specific, with 2026 choices mixed in |
| Data build | `2026/build_data.mjs` | domain-specific; takes a CSV path and a year |
| Fonts, MP4 muxer | `2026/vendor/` | vendored, version pinned |
| Headless export tools | `2026/tools/` | work, but were written ad hoc during the session |

Rendering is deterministic: randomness comes from `ctx.seed` and hash functions, and
`performance.now` only drives live playback. So a frozen `data.js` plus the same code
reproduces the same frames.

**Nothing in `wrapped/` is in version control.** `.gitignore` excludes the whole
folder because `data.js` holds real names. The code exists only in Dropbox.

### 2026 choices that are hard-coded

All of these should move to config:

- `slides.js`: `ORDER`, `PACE`, `NOT_MOST_PLAYED` (workshop and performance
  exclusions), `CYCLE_NOTE` (the Dvořák footnote), kicker and coda text ("SPREADING
  THE LOVE OF BOCCHERINI", "Danke."), the default background.
- `slides.js`, outro: **"3 Haydn cycles" is a literal 3.** This is a bug; it should
  come from `D.cycles`.
- `sound.js`: `HOW_DO_YOU_DO` and `OP48_5`, the two score quotes.
- `build_data.mjs`: `HOUSE`, the house violinists' first names. These are real names,
  so they belong in private data, not code.

## Target layout

```
wrapped/
  LEARNINGS.md  SPEC.md  README.md
  engine/                 generic; tracked in git
    engine.js  sound.js  player.js  export.js  vendor/
    tools/                export, finish, shoot, audio, check
  decks/
    chamber-2026/         one folder per deck; tracked
      deck.config.mjs     order, pace, copy, exclusions, quotes, background, formats
      slides.js           this deck's slides (may import shared slide types)
      build_data.mjs      CSV → data.js
      index.html
      private/            gitignored: data.js, names, raw CSV snapshot
      output/             gitignored: reel/, stories/, post/, manifest.json
```

Slides stay in the deck folder. See **Later, maybe: shared slide types**.

## Config

`deck.config.mjs` exports one object. Sketch:

```js
export default {
  title: 'My year in chamber music', year: 2026,
  order: ['title', 'pieces', /* … */ 'outro'],
  pace: { pieces: 7.5, days: 8 },              // seconds per slide, where it differs
  reelLimit: 180,                               // seconds; a check fails above it
  background: 'bright',
  names: 'initials',                            // initials | first | full
  copy: { 'boccherini-circle': { kicker: 'SPREADING THE LOVE OF BOCCHERINI' }, 'haydn-circle': { coda: 'Danke.' } },
  exclude: { mostPlayed: ['Grieg', 'Dvorak', /* … */ 'Haydn 50#6'] },
  notes: { cycles: { Dvorak: 'Dvořák: Nos. 8–14, the standard set · quartetroulette.com/dvorak' } },
  quotes: { haydn: 'quotes/op33no5.json', boccherini: 'quotes/op48no5.json' },
  formats: { reel: 1920, stories: 1920, post: 1440 },
};
```

Quotes become data files produced by `tools/kern_phrase.py` (or a MusicXML
equivalent), so a new deck brings its own music without editing `sound.js`.

## Commands

Each step is a command; `all` runs them in order. Each can be rerun on its own.

```
npm run wrapped -- chamber-2026 data     # raw CSV → private/data.js (snapshot the CSV too)
npm run wrapped -- chamber-2026 check    # render every slide headless; run the checks below
npm run wrapped -- chamber-2026 export   # reel + stories + post → output/, AAC, date tags
npm run wrapped -- chamber-2026 all
```

`export` takes `--only reel|stories|post` and `--slides id,id` for partial reruns.
It calls the encoder directly (never a page button) and streams files to disk.

## Reproducibility

- **Freeze the inputs.** `data` copies the raw CSV into `private/` next to `data.js`.
  A posted deck is never rebuilt from the live sheet, which keeps changing.
- **Write a manifest.** `output/manifest.json` records, for every file: git commit,
  hashes of `data.js` and the config, vendor versions, settings (format, names,
  background, sound), duration, and audio codec.
- **Regenerate** = check out that commit and run `export`. The check step compares the
  new manifest with the old one and reports any difference.
- **Pin the toolchain.** Playwright version in `package.json`; `ffmpeg` version noted
  in the manifest.

## Checks

These enforce the lessons from `LEARNINGS.md` that can be enforced. `check` runs all
of them; `export` runs them first and refuses to export on failure.

| Check | Lesson |
|---|---|
| No page errors on any slide, at t = 0, mid and end | basic |
| Frame 0 differs clearly from the empty background | the first frame is the cover |
| No two slides have near-identical frame 0 | look-alike thumbnails can't be ordered |
| Reel length ≤ `reelLimit` | Reel limit |
| Audio peak < 0.9 on every slide | clipping |
| Fonts loaded are the vendored ones | fallback fonts in headless renders |
| Exported audio is AAC | Instagram |
| Privacy scan: no name from the private name list appears in tracked files | names never in git |

## Privacy

- Tracked: engine, slides, config, tools, docs. Untracked: `private/` and `output/`.
- Slides refer to people only through `ctx.name(i)`, which applies the `names` setting.
- The privacy check above runs in a pre-commit hook for `wrapped/`.

## Migration plan

In order. Each step leaves a working deck.

1. **Put the code in git.** Move `HOUSE` out of `build_data.mjs` into a private
   file, and `data.js` into `private/`. Replace the `wrapped/` line in `.gitignore`
   with the rules under **Decisions**. Run the privacy scan before the first commit.
   *(1 hour)*
2. **Extract the config.** Move the hard-coded choices above into
   `deck.config.mjs`, fix the literal "3 Haydn cycles", and move the quotes into data
   files. Exported frames should be unchanged. *(2–3 hours)*
3. **Split engine from deck.** Move `engine.js`, `sound.js`, the generic half of
   `app.js`, `vendor/` and `tools/` to `engine/`. *(1–2 hours)*
4. **One export command** with the manifest, replacing the ad hoc tools. *(2 hours)*
5. **Checks,** including frame-0 and thumbnail distinctness. *(2 hours)*
6. **Regenerate 2026** from the frozen inputs and compare with the posted files, to
   prove the pipeline.

## Decisions

**Code lives in this repo,** unless there's a reason it can't. The only reason found
is real names, and they're confined to data files plus one list in
`build_data.mjs`. A scan of every code, tool and doc file in `wrapped/` against the
alias tables found no other names.

Tracked: the engine, slides, sound, player, `index.html`, `tools/`, `vendor/`
(fonts and the MP4 muxer, both with their licences) and the docs.

Ignored, with the reason:

| Path | Why |
|---|---|
| `wrapped/**/private/` (`data.js`, the raw CSV snapshot, house names) | real names |
| `wrapped/**/output/`, `wrapped/**/previews/` | rendered media, 900 MB+, regeneratable |
| `wrapped/music-log-2025-12-31.csv`, `stories-2026.md`, `summary.json`, `wrapped.py` | the 2025 deck's data and notes; contain names |
| `wrapped/figma/`, `wrapped/figma.zip` | the 2025 Figma export, 383 MB with `node_modules` |

The Boccherini quote in `sound.js` (Op. 48 No. 5, bars 0–4, from the owner's own
edition) is fine to publish.

If a future deck is about something other than chamber music, it can still live here
as another `decks/` folder. Split `engine/` into its own package only if a deck has to
live in another repo.

## Later, maybe: shared slide types

Not now. There is one deck, so any abstraction would be a guess. Revisit when a second
deck exists and wants a slide the first one has.

Candidates from 2026: number reveal, sunflower (one seed per item), city of days,
network circle, long tail, cycles grid, year-by-year stacked dots.

| | Copy the slide into the new deck | Share it from `engine/slides/` |
|---|---|---|
| Cost now | none | parameterise colours, copy, data shape and sound |
| Changing it for one deck | edit freely | options or forks; each change risks the other deck |
| Regenerating an old deck | unaffected | needs the engine version it was posted with (the manifest's commit covers this) |
| Fixes | applied by hand to each copy | applied once |

The likely right answer even then: copy first, and share only a slide that two decks
have both needed *unchanged*.
