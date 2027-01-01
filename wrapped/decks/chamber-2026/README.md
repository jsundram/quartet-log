# 2026 deck

Twenty animated slides (Instagram's carousel limit), rendered in WebGL, saved as PNG and MP4 for Instagram.

**Open it:** `open wrapped/decks/chamber-2026/index.html` in Chrome (it works straight from disk).

**Save:** pick a size (Story 9:16, Post 4:5 or 3:4), then save one slide or "Save every slide".
Videos are rendered frame by frame at 30 fps (H.264), so a slow preview doesn't matter.
Everything that matters sits in the middle 1080×1350, so the same slide works as a post and as a story.

**The numbers are frozen.** This deck was posted, so `private/data.js` is the input the posted files were made
from, and `npm run wrapped -- chamber-2026 data` refuses to rebuild it. For a new deck, `scripts/fetch_raw.sh`
then `npm run wrapped -- <deck> data` snapshots the sheet and builds from the snapshot in the config's time zone.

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

## Exporting headless

Run from the repo root.

    npm run wrapped -- chamber-2026 check                      # the checks, at every format (~1 min)
    npm run wrapped -- chamber-2026 export                     # Reel, stories, post, cover → output/ (~40 min)
    npm run wrapped -- chamber-2026 export --only reel         # just the Reel (~14 min)
    npm run wrapped -- chamber-2026 export --slides viola      # viola's story and post files
    npm run wrapped -- chamber-2026 export --out /tmp/x --only post --slides title   # a test, away from output/

`check` renders every slide headless and runs the checks in `wrapped/engine/tools/check.mjs`: no page errors,
a frame 0 that shows something, no two frame 0s alike, the Reel limit, audio peaks, the vendored fonts and the
privacy scan. This deck fails two of them: eleven slides open blank, and the two circles open identically. So
`export` now refuses it. It was regenerated and matched the posted files at commit `df4cce2`, whose config excused
those slides; to regenerate it again, check that commit out.
`export` runs `check` first and refuses on a failure. It renders in headless Chrome, converts the audio to AAC, stamps Apple capture dates (first slide
newest, `BASE_TIME=2026-12-31T20:00` to fix them), and records every file in `output/manifest.json`: the
commit, hashes of `data.js` and the config, vendor files, toolchain and each file's settings. `data`
would rebuild `private/data.js` from the sheet, but this deck is frozen and refuses.

The tools in `wrapped/engine/tools/` take the deck first; each script's first line gives its arguments.

    node wrapped/engine/tools/shoot.mjs chamber-2026 out/ 1920 days 4        # a PNG of a slide at t = 4 s
    node wrapped/engine/tools/audio.mjs chamber-2026 out/                    # every slide's sound as WAV, with peaks
    node wrapped/engine/tools/compare.mjs wrapped/decks/chamber-2026/output wrapped/2026/output   # regenerated vs posted
    wrapped/engine/tools/finish.sh out/*.mp4                                 # Opus → AAC, Apple capture dates
    python3 wrapped/engine/tools/kern_phrase.py score.krn 4                  # a kern score's first bars → a quotes/ file's notes
    python3 wrapped/engine/tools/musicxml_phrase.py score.xml 2              # the same from MusicXML

Both quotes rebuild from the public scores in `scores/`: `musicxml_phrase.py 033_5m1.xml 2 3.5` and `kern_phrase.py Op48-5.krn 4 12`.

## What was posted

The posted files are in `wrapped/2026/output/`, outside this folder, and are never rewritten.
The carousel was posted before three changes: the title now opens on the formed year, the days slide's
towers glow less up close, and the viola slide ends on its open strings. `output/` has the new versions.
The story and post files for gaps, viola and Haydn circle hold their last frame longer (1.2, 1.7 and
0.7 s), so each shows a different length in Instagram's picker.

Lessons for next time are in `../../LEARNINGS.md`; the plan to make this reusable is `../../SPEC.md`.
