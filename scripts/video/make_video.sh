#!/usr/bin/env bash
# Re-record the version 2 walkthrough from the real app, offline. Needs Python 3 + playwright, Chrome or Chromium, and ffmpeg.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="$ROOT/scripts/video/out"; PORT="${VIDEO_PORT:-3055}"
rm -rf "$OUT"; mkdir -p "$OUT"
ORBIT_PORT="$PORT" SLACK_BOT_TOKEN= SLACK_APP_TOKEN= QUOTA_DATABASE_URL= node "$ROOT/orbit/server.js" --offline > "$OUT/server.log" 2>&1 &
trap 'kill $! 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 0.2; done
python3 "$ROOT/scripts/video/record.py" --url "http://127.0.0.1:$PORT" ${CHROME:+--chrome "$CHROME"}
python3 "$ROOT/scripts/video/encode.py"
