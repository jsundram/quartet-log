# 2026 deck

Twenty animated slides (Instagram's carousel limit), rendered in WebGL, saved as PNG and MP4 for Instagram.

**Open it:** `open wrapped/decks/chamber-2026/index.html` in Chrome (it works straight from disk).

**Save:** pick a size (Story 9:16, Post 4:5 or 3:4), then save one slide or "Save every slide".
Videos are rendered frame by frame at 30 fps (H.264), so a slow preview doesn't matter.
Everything that matters sits in the middle 1080×1350, so the same slide works as a post and as a story.

**Refresh the numbers** (e.g. after Dec 31):

    scripts/fetch_raw.sh
    node wrapped/decks/chamber-2026/build_data.mjs

`build_data.mjs` runs the sheet through the app's own processed view, so the counts match the app.
"All the Haydn" and "all the Boccherini" mean the app's catalogue (`static/data/all_works.json`):
68 and 91 quartets. The house guests are listed by first name in `private/house.json`.
A Haydn cycle counts the first time each quartet was played from that seat this year.

`private/` holds real names and is gitignored: `data.js`, `house.json`, and `data-raw.csv`, the sheet
`data.js` was built from. Before committing, run `node wrapped/engine/tools/privacy.mjs`.

**Don't rebuild `data.js` to regenerate what was posted.** It is the frozen input; the sheet keeps changing.
`private/data-raw.csv` rebuilds it byte for byte, in the America/New_York time zone.

Files: `deck.config.js` (this deck's choices: order, pacing, copy, exclusions, quotes, formats), `slides.js`
(the slides), `names.js` (how a collaborator's name is shown), `quotes/` (the Haydn and Boccherini quotes),
`build_data.mjs` and `index.html`. The renderer, synth, player, exporter, vendored fonts and muxer, and the
tools are shared, in `../../engine/`.

## Exporting headless (`engine/tools/`)

Run from the repo root; each script's first line gives its arguments. The first is the deck.

    node wrapped/engine/tools/export-reel.mjs chamber-2026 out/reel.mp4      # whole deck, 1080×1920 (~14 min)
    node wrapped/engine/tools/export-reel.mjs chamber-2026 out/test.mp4 1    # first slide only: test first
    node wrapped/engine/tools/export-slide.mjs chamber-2026 out/viola 1440 viola
    node wrapped/engine/tools/export-all.mjs chamber-2026 out/               # Reel, stories, post, cover (~40 min)
    wrapped/engine/tools/finish.sh out/*.mp4                                 # Opus → AAC, Apple capture dates
    node wrapped/engine/tools/shoot.mjs chamber-2026 out/ 1920 days 4        # a PNG of a slide at t = 4 s
    node wrapped/engine/tools/audio.mjs chamber-2026 out/                    # every slide's sound as WAV, with peaks
    python3 wrapped/engine/tools/kern_phrase.py score.krn 4                  # a kern score's first bars → a quotes/ file's notes

## What was posted

The posted files are in `wrapped/2026/output/`, outside this folder, and are never rewritten.
The carousel was posted before three changes: the title now opens on the formed year, the days slide's
towers glow less up close, and the viola slide ends on its open strings. `output/` has the new versions.
The story and post files for gaps, viola and Haydn circle hold their last frame longer (1.2, 1.7 and
0.7 s), so each shows a different length in Instagram's picker.

Lessons for next time are in `../../LEARNINGS.md`; the plan to make this reusable is `../../SPEC.md`.
