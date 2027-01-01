#!/bin/bash
# finish.sh <video.mp4>...: makes exported videos ready for Instagram, in place.
# Headless Chrome can't encode AAC, so the page falls back to Opus; Instagram wants AAC.
# Also stamps an Apple capture date, one second apart in argument order, first file newest,
# so a newest-first list shows them in order (Photos honours it; Instagram's picker doesn't).
# COUNT=k numbers the first file k instead of $#, so a file redone alone keeps its place.
set -e
base=${BASE_TIME:-$(date +%Y-%m-%dT%H:%M)}; tz=$(date +%z); n=${COUNT:-$#}; T=$(mktemp -d "${TMPDIR:-/tmp}/finish.XXXXXX")
for f in "$@"; do
  s=$(printf %02d "$n"); n=$((n - 1))
  ffmpeg -nostdin -v error -y -i "$f" -c:v copy -c:a aac -b:a 192k \
    -movflags +faststart+use_metadata_tags \
    -metadata creation_time="${base}:${s}Z" -metadata "com.apple.quicktime.creationdate=${base}:${s}${tz}" "$T/x.mp4"
  mv "$T/x.mp4" "$f"
  echo "$(basename "$f"): $(ffprobe -v error -show_entries stream=codec_name -of csv=p=0 "$f" | tr '\n' ' ')"
done
