# Wrapped: refactor spec

Turn the 2026 chamber-music deck into software that a 2027 deck, or a wrapped
deck about something else entirely, can start from. Read `LEARNINGS.md` first; this
spec assumes it.

The migration below is done. This file now describes what was built and why, so the
next deck starts from the decisions rather than re-deriving them.

## Goals

1. **Reusable.** A new deck means new data, a new config and its own slides. The
   engine, sound, player, exporter and checks carry over unchanged.
2. **Learnings travel with the code.** `LEARNINGS.md` is the first thing a new project
   reads. The checks below enforce the lessons that can be enforced.
3. **Regeneratable.** One command rebuilds every output of a posted deck from frozen
   inputs. Rendered frames match exactly; encoded video mostly does (see **Reproducibility**).

**Not goals:** a general slide framework, a GUI editor, or server hosting. The deck
stays one static page that opens from disk.

## Layout

```
wrapped/
  LEARNINGS.md  SPEC.md
  README.md               the 2025 deck's process notes
  engine/                 shared; tracked
    engine.js             renderer: WebGL, bloom, tone map, particles, boxes, sprites
    sound.js              synth: pluck, chime, swell, whoosh, room, offline render; quote registry
    player.js player.css  preview, scrub, the page's save buttons
    export.js             the encoder: slides → MP4 or PNG
    wrapped.mjs           the command (npm run wrapped)
    vendor/               fonts (OFL) and Mediabunny (MPL-2.0), version pinned
    tools/                check, compare, privacy, shoot, audio, finish.sh, kern and MusicXML phrases, lib
  decks/
    chamber-2026/         one folder per deck; tracked
      deck.config.js      order, pace, copy, exclusions, quotes, formats, holds
      slides.js           this deck's slides, and its act roots
      names.js            how a collaborator's name is shown
      quotes/             one classic script per score quote
      build_data.mjs      CSV → data.js
      index.html
      private/            gitignored: data.js, house.json, data-raw.csv (the snapshot), scores/
      output/             gitignored: reel/, stories/, post/, the cover, manifest.json
  2026/output/            gitignored: the files actually posted, left where they were
```

The page loads, in order: the engine's fonts, muxer, `engine.js`, `sound.js` and
`export.js`; the deck's `private/data.js`, `deck.config.js`, `names.js` and
`slides.js`; then `player.js`, which loads the quotes the config names.

Rendering is deterministic: randomness comes from `ctx.seed` and hash functions, and
`performance.now` only drives live playback. A frozen `data.js` plus the same code
reproduces the same frames, pixel for pixel.

## The file:// rule

The deck opens from disk, and Chrome refuses ES modules and `fetch` from `file://`.
So everything the page reads is a classic script that sets a global:

- `deck.config.js` sets `globalThis.WRAPPED_CONFIG`. Node reads the same file with
  `await import()`, which runs it for the same side effect. (The plan said
  `deck.config.mjs` exporting an object; the page couldn't load that.)
- A quote is `quotes/<name>.js`, setting `Sound.quotes.<name>`, not a JSON file.
  It can also carry comments about its source edition, which JSON can't.

## Config

`deck.config.js`, for 2026:

```js
globalThis.WRAPPED_CONFIG = {
  title: 'My year in chamber music', brand: 'Chamber Music Wrapped', year: 2026,
  frozen: true,                                 // posted: `data` won't rebuild data.js
  timeZone: 'America/New_York',                 // the sheet's timestamps are read in it
  order: ['title', 'pieces', /* … */ 'outro'],
  pace: { pieces: 7.5, days: 8 /* … */ },       // seconds, where shorter than written
  reelLimit: 180,
  background: 'bright', names: 'initials',
  copy: { 'boccherini-circle': { kicker: 'SPREADING THE LOVE OF BOCCHERINI', coda: 'Grazie.' }, 'haydn-circle': { coda: 'Danke.' } },
  exclude: { mostPlayed: ['Grieg', /* … */ 'Haydn 50#6'] },
  notes: { cycles: { Dvorak: 'Dvořák: Nos. 8–14, the standard set · quartetroulette.com/dvorak' } },
  quotes: { haydn: 'op33no5', boccherini: 'op48no5' },   // files in quotes/
  formats: { reel: 1920, stories: 1920, post: 1440 },
  hold: { gaps: 1.2, viola: 1.7, 'haydn-circle': 0.7 },   // seconds, in story and post files
};
```

Still in deck code, on purpose: the act each slide belongs to, its background and its
root note (`ACT`, `ACT_ROOT`, `ACT_OF` in `slides.js`), the composer accents, and the
palette. They are how this deck's slides are written, not choices a year changes.
`sound.js` plays a low fifth on `slide.root` as each slide opens, and nothing if a
slide has no root.

Quotes come from `tools/kern_phrase.py` (Humdrum kern) or `tools/musicxml_phrase.py`
as `[part, start, length, Hz]` in quarters, length 0 for a grace note, plus `beat`
(seconds per quarter) and `soft`. Both 2026 quotes rebuild exactly from the scores in
`private/scores/`: `musicxml_phrase.py 033_5m1.xml 2 3.5` and
`kern_phrase.py Op48-5.krn 4 12`. The scores are private only because the Haydn
file's source licence is unknown.

## Commands

```
npm run wrapped -- chamber-2026 data     # sheet → private/data-raw.csv (snapshot) → private/data.js
npm run wrapped -- chamber-2026 check    # render every slide headless at each format; run the checks
npm run wrapped -- chamber-2026 export   # check, then reel + stories + post + cover → output/
npm run wrapped -- chamber-2026 all      # data (skipped when frozen), check, export
```

`data` takes `--csv`; a deck with `frozen: true` refuses it. `export` takes
`--only reel,stories,post,cover`, `--slides id,id` (single-slide files only) and
`--out <dir>`. It calls the encoder directly (never a page button), streams each file
to disk 8 MB at a time, converts the audio to AAC, and stamps Apple capture dates:
`BASE_TIME` fixes them, and each file's second is its place in the deck, so a file
redone alone keeps its date. `export` fails on any video that isn't AAC afterwards.

`tools/` takes the deck first: `shoot.mjs` (a PNG of a slide at any t), `audio.mjs`
(each slide's WAV and peak). The rest don't: `compare.mjs` (a regenerated output folder
against the posted one), `privacy.mjs`, `finish.sh`, `kern_phrase.py`,
`musicxml_phrase.py`.

## Reproducibility

- **Freeze the inputs.** `private/data-raw.csv` is the sheet `data.js` was built
  from; it rebuilds 2026's `data.js` byte for byte. A posted deck is marked `frozen`.
- **The time zone is an input.** Days and hours come from timestamps read in local
  time. `data` runs the build in the config's `timeZone`.
- **Write a manifest.** `output/manifest.json` records the commit at the start of the
  export (`-dirty` if `wrapped/` had changes), hashes of `data.js`, the config and the
  vendored files, node, Playwright, Chromium and ffmpeg versions, `BASE_TIME`, and for
  each file its slides, size, names, background, sound, hold, duration, audio codec
  and hash.
- **Video doesn't always repeat.** At 1080×1920, headless Chrome's H.264 encoder gave
  identical pictures run after run: the regenerated Reel and 17 of 20 stories decode
  pixel for pixel like the posted ones. At 1080×1440 it doesn't: two exports of the
  same code differ by about 45 dB PSNR, 39 dB on the particle-heavy outro. Nobody has
  found why. So compare what is deterministic:
  - rendered frames: `shoot.mjs` PNGs are byte-identical run to run;
  - audio: within 1 LSB of 16-bit run to run (the offline renderer's rounding);
  - frame 0 of an export: identical, unless the posted file was re-encoded later;
  - lengths, audio codec and capture dates: identical;
  - the PNG cover: byte for byte.
  `compare.mjs` reports all of these.
- **Regenerate** = check out the manifest's commit and run `export`, then
  `compare.mjs` against the posted files.
- **Pin the toolchain.** Playwright in `package.json`; the rest in the manifest.

## Checks

`check` runs them at every format height; `export` runs them first and refuses on a
failure. The thresholds were measured on the 2026 deck and live in `tools/check.mjs`.

| Check | Lesson | How |
|---|---|---|
| `errors` | basic | no page error or exception at t = 0, mid and end |
| `frame0` | the first frame is the cover | ≥ 1% of the central 1080×1350 changes by more than 48/255 from the slide's own background with nothing drawn (the same `begin`/`end`, replayed). A blank slide with its footer scores 0.2%; one with a mark on it, 1.6% or more |
| `lookalike` | look-alike thumbnails can't be ordered | frame 0s at 54×68 differ by ≥ 2/255 per channel. Two blanks on one background score under 1; a mark against a blank, 3 to 6 |
| `reel` | Reel limit | the frames, not the nominal lengths, fit `reelLimit` |
| `peak` | clipping | every slide's audio peak < 0.9 |
| `fonts` | fallback fonts in headless renders | the vendored Inter and Manrope faces loaded |
| `privacy` | names never in git | `privacy.mjs`; skipped, and says so, where there are no names to scan against |
| AAC | Instagram | after `export`, on every video |

`lookalike` misses two different pictures that read alike: the 2026 title and outro
are both a particle "2026", and score as distinct.

The 2026 deck fails two checks: 11 slides open blank (`frame0`), and blanks on one
background look alike, as do the two circle slides, which open identically
(`lookalike`). So `export` refuses it. To regenerate it, check out `df4cce2`: its
config excused those slides by name, and there the regeneration matched the posted
files. The excuse mechanism was removed after that, so no new deck can lean on it.

## Privacy

- Tracked: engine, slides, config, tools, docs. Untracked: `private/` and `output/`.
- Slides refer to people only through `ctx.name(i)`, which the deck's `names.js`
  answers with the page's name style.
- `privacy.mjs` scans against the alias tables (loaded the way the audits load them)
  plus every deck's `private/data.js` people and `house.json`. A full name matches as
  a phrase in any case; a capitalised word of three letters or more matches alone,
  with its case. Vendored `*.min.js` files are skipped (Mediabunny lists ID3 genres);
  a line can carry `privacy-scan: ok`, which names nobody (2026's month list has "Jan").
- The pre-commit hook scans the staged copy of anything staged under `wrapped/` and
  blocks the commit on a hit. CI has no names, so the scan can't run there.
- The scan covers `wrapped/` only. Test fixtures elsewhere use the published-list
  names CLAUDE.md prescribes, and some of those are in the log: that's expected, and
  screening them would be the mistake.

## Migration plan

Done, one commit each, on `wrapped-refactor`:

1. **Put the code in git.** `HOUSE` to `private/house.json`, `data.js` to `private/`,
   with a snapshot of the sheet. Lint now covers `wrapped/`, which meant declaring the
   classic scripts' globals and removing six unused variables.
2. **Extract the config.** The outro's literal "3 Haydn cycles" now counts seats
   with every Haydn quartet played, which is 3.
3. **Split engine from deck.** This also moved `wrapped/2026/` to
   `decks/chamber-2026/`, which the plan didn't list; the posted files stayed put.
4. **One export command** with the manifest, replacing `export-all`, `export-reel`
   and `export-slide`.
5. **Checks** and the pre-commit privacy hook.
6. **Regenerate 2026.** The posted files weren't all made by the code: three had their
   last frame held by hand with ffmpeg, so `hold` went into the config first. Then
   `all` rebuilt all 42 files in 42 minutes, and `compare.mjs` against
   `wrapped/2026/output/` found: the Reel and 17 stories identical in picture; the three
   held stories and all 20 posts within encoder noise, frame 0 identical except where
   the posted file was re-encoded; every length and audio codec the same. Two
   differences are on the posted side. The posted cover predates the title slide's last
   change (53.7 dB). The posted Reel was converted to AAC without `finish.sh`, so it has
   no capture date.

Every step was verified against a byte-exact baseline taken before step 1: 67 PNGs
(every slide at t = 0, t = 3 and its still; three at 1920; four with full names) and
every slide's audio.

## Decisions

**Code lives in this repo,** unless there's a reason it can't. The only reason found
is real names, and they're confined to `private/` files.

Ignored, with the reason:

| Path | Why |
|---|---|
| `wrapped/**/private/` (`data.js`, the sheet snapshot, house names) | real names |
| `wrapped/**/output/`, `wrapped/**/previews/` | rendered media, 900 MB+, regeneratable |
| `wrapped/music-log-2025-12-31.csv`, `stories-2026.md`, `summary.json`, `wrapped.py` | the 2025 deck's data and notes; contain names |
| `wrapped/figma/`, `wrapped/figma.zip` | the 2025 Figma export, 383 MB with `node_modules` |

The Boccherini quote (Op. 48 No. 5, bars 0–4, from the owner's own edition) is fine to
publish.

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
