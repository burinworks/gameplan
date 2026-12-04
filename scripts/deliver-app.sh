#!/usr/bin/env bash
# Builds a fresh Gameplan.app, quits the running copy and opens the new installer, ready to drag to Applications.
# Usage: npm run app:deliver
set -euo pipefail
cd "$(dirname "$0")/.."

APP_ID="dev.gameplan.app"
DMG_DIR="src-tauri/target/release/bundle/dmg"

# Rust lives in ~/.cargo/bin, which a non-login shell may not have on PATH.
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
command -v cargo >/dev/null || { echo "cargo not found: install Rust (https://rustup.rs)"; exit 1; }

# A mounted Gameplan installer makes the next dmg build fail, so eject any left open.
eject_installers() {
  for vol in /Volumes/Gameplan*; do
    [ -d "$vol" ] && hdiutil detach "$vol" -quiet || true
  done
}
eject_installers
rm -f "$DMG_DIR"/rw.*.dmg

echo "› building Gameplan.app"
npm run app:build

# Quit with the app's own Quit, so it stops its engine cleanly (killing it leaves alerts on screen).
if pgrep -f "Gameplan.app/Contents/MacOS/gameplan" >/dev/null; then
  echo "› quitting the running Gameplan"
  osascript -e "tell application id \"$APP_ID\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do
    pgrep -f "Gameplan.app/Contents/MacOS/gameplan" >/dev/null || break
    sleep 0.5
  done
  if pgrep -f "Gameplan.app/Contents/MacOS/gameplan" >/dev/null; then
    echo "› Gameplan did not quit in 10s; stopping it"
    pkill -TERM -f "Gameplan.app/Contents/MacOS/gameplan" || true
    sleep 2
  fi
fi

DMG="$(ls -t "$DMG_DIR"/Gameplan_*.dmg | head -1)"
echo "› opening $DMG"
open "$DMG"
echo "Drag Gameplan to Applications, choose Replace, eject the disk, then open Gameplan."
