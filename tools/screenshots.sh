#!/usr/bin/env bash
# Capture the 4 screenshots from the real app with headless Chrome (file://, no server, no network),
# 1280x1000 window cropped to 1280x800 by tools/crop.ps1 (Windows) — see README.
set -euo pipefail
CHROME="${CHROME:-$LOCALAPPDATA/Google/Chrome/Application/chrome.exe}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; RAW="${TEMP:-/tmp}/botarena-shots"; mkdir -p "$RAW"
PAGE="$(cygpath -m "$ROOT/game/index.html" 2>/dev/null || echo "$ROOT/game/index.html")"
node -e 'for (const s of require(process.argv[1])) console.log(s.name + " " + s.query.slice(1))' "$ROOT/shots.json" |
while read -r name query; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1280,1000 --virtual-time-budget=3000 --screenshot="$RAW/$name" "file:///$PAGE?$query" 2>/dev/null
done
powershell -NoProfile -File "$ROOT/tools/crop.ps1" -Raw "$RAW" -Dst "$ROOT/screenshots"
