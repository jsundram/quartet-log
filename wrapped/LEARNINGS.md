# What the 2026 deck taught

Read this before starting a new wrapped deck, for chamber music or anything else.
Each item cost real time in 2026. The plan for turning the 2026 code into reusable
software is in `SPEC.md`.

## Decide the platform first

The post, the Reel, the stories and the Facebook post each have different rules, and
most of the late-night pain came from learning them after the export.

- **The first frame is the cover.** iPhone Photos, Instagram's picker and the profile
  grid all show a video's first frame. The 2026 title opened on sparkles, so the
  posted carousel's grid tile is pink static. Design every slide so its first frame
  already says what it is: the headline on screen at t = 0, with motion *after*.
- **Check it.** Eleven of the twenty 2026 slides open on their background alone, and
  the two circle slides open identically; `check` now catches both (`frame0`,
  `lookalike`). It can't tell that two particle clouds both read "2026".
- **Look-alike first frames make ordering impossible.** Instagram's picker lists
  videos in the order they arrived on the phone, and AirDrop delivers a batch in
  random order. With 20 near-identical thumbnails, picking them in deck order took
  screenshots and a lookup table. An Apple capture-date tag (`finish.sh`) fixes the
  order in Photos but not in Instagram's picker.
- **Carousel:** up to 20 items. 3:4 (1080×1440) works for video. Several videos stay a
  post; a single video becomes a Reel.
- **Reel:** under 3:00. Plan slide timing against that from the start; 2026 needed
  per-slide pacing (`pace` in the deck's config) to come in at 2:58.5.
- **Stories:** 9:16 (1080×1920). Twenty story videos were more trouble than they were
  worth. Sharing the Reel to your story does the same job in one tap.
- **Facebook:** upload the Reel file as a video.
- **Post and story files are different.** Keep them in separate folders; the 3:4 post
  files get bands above and below in a story.
- Keep everything important inside the middle 1080×1350, so one layout serves every
  format.

## Design

- **Bloom washes colour toward white.** Composer colours became indistinguishable on
  a bright background. The fix was a hue-preserving tone map (in `engine.js`). Check
  categorical colours on the final background, with bloom on.
- **Glow hides structure up close.** Bright, blooming objects near the camera merge
  into one blob (the days-slide towers). Lower brightness and bloom while close, and
  raise them as the camera pulls back.
- **Small bright sprites bloom to white.** Dots that have to keep their colour belong
  on the 2D text layer, not in the WebGL scene.
- **One colour, one meaning.** Gold was already 2nd violin, so it couldn't also mean
  "complete". Completed cycles became filled discs with a check mark.
- **Text over a moving scene needs a scrim.** The kicker has a soft dark pool behind it.
- **Watch the seams.** Merging two slides (composers into top composers) first left a
  moment with no text on screen; bring the next headline in *during* the motion.
- **Read it aloud.** Tight typography made "43% of your pieces started then midnight"
  read as one phrase. Spacing is part of the sentence.
- **Label crowded graphs inside the marks.** Callouts around a network were awkward;
  initials inside each node were clearer.

## Voice and content

- **Write it in the poster's voice.** It's "my year", "new to me", "MY PART", not
  "your log".
- **The data doesn't know the story.** The most-played work was a workshop piece, and
  another was a performance piece. Both were excluded from "Most played" by hand.
  Ask which highlights mean what the numbers suggest.
- **Check claims against the rows.** "Played 11 times" looked like rehearsal for a
  performance; the log showed no repeated group within two weeks. Look before you
  write the caption.
- **Keep the things you love.** The long tail stayed because the owner liked it, not
  because it tested well.
- Twenty slides was right for the carousel limit, and tight for 3:00.

## Privacy

- **Real names never go in git.** They live in each deck's gitignored `private/`, and a
  pre-commit hook scans what's staged under `wrapped/`. The default export shows
  initials, drawn as monogram badges.
- Refer to sensitive notes in the sheet by date and piece only.

## Sound

- **Pick a key, not a mood.** A pentatonic palette sounded "vaguely eastern". Plain
  G major worked. Act roots move I–IV–V–vi.
- **Synthesised bowing sounds like brass.** Every musical quote became gentle
  pizzicato (Karplus–Strong with a plucked-string excitation, not noise).
- **Quote real music from real scores.** The Haydn and Boccherini quotes were parsed
  from MusicXML and Humdrum kern (`tools/kern_phrase.py`), then checked note by note
  against the score. A quote should feel like a joke shared with people who know it.
- **Theme over bed.** Background plucks under a quote must sit well below it (about
  3.7× quieter in the Haydn slide).
- **Musical puns land.** The title plucks the violin's open strings; the viola slide
  plucks the viola's C–G–D–A, where the low C is the string a violin doesn't have.
  End on the pun, with nothing after it.
- Every slide needs a sound, or the silent ones feel broken.

## Rendering and export

- **`file://` rules out modules and `fetch`.** The deck opens from disk, so the config,
  the data and the quotes are classic scripts that set globals, not `.mjs` or JSON.
- **Vendor the fonts on day one.** Chrome blocks web fonts from `file://`, and
  headless renders silently used fallback fonts. Fonts are base64 `FontFace` objects
  in `vendor/fonts.js`, including Latin Extended (ř, č).
- **Headless Chrome can't encode AAC.** The page falls back to Opus; `tools/finish.sh`
  converts the audio to AAC, which Instagram requires.
- **Call the encoder; don't click the button.** A page button that saves via a browser
  download produces nothing headless. One 14-minute Reel render was thrown away.
  `npm run wrapped -- <deck> export` calls the encoder directly and streams each file
  out in 8 MB chunks.
- **Test a long render on one slide first.** `export --out /tmp/x --only post --slides
  title` takes about a minute.
- **Finish in code, not by hand.** Three posted files had their last frame held with
  ffmpeg after export, and the Reel was converted to AAC without capture dates. No
  command could make them again until the hold went into the config.
- **The video encoder doesn't always repeat itself.** At 1080×1440 two exports of the
  same code differ (about 45 dB PSNR); at 1920 they have matched exactly. To prove a
  change left the deck alone, compare `shoot.mjs` PNGs, which are byte-identical run to
  run, and audio to within 1 LSB.
- **The data depends on the time zone.** Timestamps become days and hours in local
  time; the config names the zone and `data` uses it.
- `ffmpeg` inside a `while read` loop eats stdin; pass `-nostdin`.
- In the macOS sandbox, Chromium needs `--single-process` (the tools add it only
  there), and one browser context per process.
- A full export (Reel, 20 stories, 20 post videos) takes about 40 minutes. The Reel
  alone takes about 14.

## Working with Claude on it

- Produce the one requested file. Don't render extra small or compressed copies.
- Render frames and look at them after every visual change, including frame 0.
- Before refactoring, take a byte-exact baseline (every slide's PNG at t = 0, mid and
  still, and its audio) and compare after each step.
- Keep scripts in the repo, not the session scratchpad; the scratchpad is temporary.
