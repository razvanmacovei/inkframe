#!/bin/bash
# Writes the audio the composition asks for, as silence, so the example renders with no voice
# service: audio/narration.wav for every video here, as long as its timeline. Both example
# scripts set "music": false and their timelines place no sound effects, so nothing else is
# needed. Audio is never committed.
set -euo pipefail
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "make-audio: ffmpeg is not installed" >&2; exit 1; }
for video in videos/*/; do
  [ -f "$video/timeline.json" ] || continue
  total="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["total"])' "$video/timeline.json")"
  mkdir -p "$video/audio"
  ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t "$total" -c:a pcm_s16le "$video/audio/narration.wav"
  echo "wrote ${video}audio/narration.wav (${total}s of silence)"
done
