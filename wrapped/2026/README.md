# 2026 deck

Twenty animated slides (Instagram's carousel limit), rendered in WebGL, saved as PNG and MP4 for Instagram.

**Open it:** `open wrapped/2026/index.html` in Chrome (it works straight from disk).

**Save:** pick a size (Story 9:16, Post 4:5 or 3:4), then save one slide or "Save every slide".
Videos are rendered frame by frame at 30 fps (H.264), so a slow preview doesn't matter.
Everything that matters sits in the middle 1080×1350, so the same slide works as a post and as a story.

**Refresh the numbers** (e.g. after Dec 31):

    scripts/fetch_raw.sh
    node wrapped/2026/build_data.mjs

`build_data.mjs` runs the sheet through the app's own processed view, so the counts match the app.
"All the Haydn" and "all the Boccherini" mean the app's catalogue (`static/data/all_works.json`):
68 and 91 quartets. The house guests are listed by first name in `private/house.json`.
A Haydn cycle counts the first time each quartet was played from that seat this year.

`private/` holds real names and is gitignored: `data.js`, `house.json`, and `data-raw.csv`, the sheet
`data.js` was built from. Before committing, run `node wrapped/2026/tools/privacy.mjs`.

Files: `deck.config.js` (this deck's choices: order, pacing, copy, exclusions, quotes, formats), `engine.js`
(renderer, bloom, tone map), `slides.js` (the slides), `sound.js` (synth), `quotes/` (the Haydn and Boccherini
quotes), `app.js` (player and export), `vendor/` (Mediabunny 1.66.5 for the MP4 container, MPL-2.0; Inter and
Manrope as base64 FontFace, OFL).

**Don't rebuild `data.js` to regenerate what was posted.** It is the frozen input; the sheet keeps changing.
`private/data-raw.csv` rebuilds it byte for byte, in the America/New_York time zone.

## Exporting headless (`tools/`)

Run from the repo root; each script's first line gives its arguments.

    node wrapped/2026/tools/export-reel.mjs out/reel.mp4        # whole deck, 1080×1920 (~14 min)
    node wrapped/2026/tools/export-reel.mjs out/test.mp4 1      # first slide only: test first
    node wrapped/2026/tools/export-slide.mjs out/viola 1440 viola
    node wrapped/2026/tools/export-all.mjs out/                 # Reel, stories, post, cover (~40 min)
    wrapped/2026/tools/finish.sh out/*.mp4                      # Opus → AAC, Apple capture dates
    node wrapped/2026/tools/shoot.mjs out/ 1920 days 4          # a PNG of a slide at t = 4 s
    node wrapped/2026/tools/audio.mjs out/                      # every slide's sound as WAV, with peaks
    python3 wrapped/2026/tools/kern_phrase.py score.krn 4       # a kern score's first bars → a quotes/ file's notes

## What's in `output/` vs what was posted

The carousel was posted before three changes: the title now opens on the formed year, the days slide's
towers glow less up close, and the viola slide ends on its open strings. `output/` has the new versions.
The story and post files for gaps, viola and Haydn circle hold their last frame longer (1.2, 1.7 and
0.7 s), so each shows a different length in Instagram's picker.

Lessons for next time are in `../LEARNINGS.md`; the plan to make this reusable is `../SPEC.md`.
