#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

NO_BROWSER=0
PORT="${PORT:-4020}"
for arg in "$@"; do
  if [ "$arg" = "--no-browser" ]; then
    NO_BROWSER=1
  fi
done

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js >= 22.18 is required." >&2
  exit 1
fi

VER="$(node -v | sed 's/^v//')"
MAJOR="${VER%%.*}"
REST="${VER#*.}"
MINOR="${REST%%.*}"
if [ "$MAJOR" -lt 22 ] || { [ "$MAJOR" -eq 22 ] && [ "$MINOR" -lt 18 ]; }; then
  echo "Error: Node.js >= 22.18 is required (found v$VER)." >&2
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dev dependencies..."
  npm install --no-audit --no-fund
fi

echo "Running Launchpad test suite..."
npm test

export HOST="127.0.0.1"
export PORT="$PORT"
URL="http://127.0.0.1:${PORT}"

if [ "$NO_BROWSER" -eq 0 ]; then
  (
    sleep 2
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$URL" >/dev/null 2>&1 || true
    elif command -v open >/dev/null 2>&1; then
      open "$URL" >/dev/null 2>&1 || true
    fi
  ) &
fi

echo "Starting Genesis402 x Token Kiosk Launchpad at ${URL} ..."
exec node src/server.ts
