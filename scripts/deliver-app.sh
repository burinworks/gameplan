#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

APP_ID="dev.gameplan.app.dev"
PROC="Gameplan Dev.app/Contents/MacOS/gameplan-dev"
DMG_DIR="src-tauri/target/release/bundle/dmg"

[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
command -v cargo >/dev/null || { echo "cargo not found: install Rust (https://rustup.rs)"; exit 1; }

eject_installers() {
  for vol in /Volumes/Gameplan*; do
    [ -d "$vol" ] && hdiutil detach "$vol" -quiet || true
  done
  for dev in $(hdiutil info | awk -v dir="$PWD/src-tauri/target/release/bundle" '/^image-path/{p=$0} /^\/dev\/disk[0-9]+\t/{if (index(p, dir)) print $1}' | sort -u); do
    hdiutil detach "$dev" -force -quiet || true
  done
}
eject_installers
rm -f "$DMG_DIR"/rw.*.dmg src-tauri/target/release/bundle/macos/rw.*.dmg

echo "› building Gameplan Dev.app"
npm run app:build

if pgrep -f "$PROC" >/dev/null; then
  echo "› quitting the running Gameplan Dev"
  osascript -e "tell application id \"$APP_ID\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do
    pgrep -f "$PROC" >/dev/null || break
    sleep 0.5
  done
  if pgrep -f "$PROC" >/dev/null; then
    echo "› Gameplan Dev did not quit in 10s; stopping it"
    pkill -TERM -f "$PROC" || true
    sleep 2
  fi
fi

DMG="$(ls -t "$DMG_DIR"/Gameplan\ Dev_*.dmg | head -1)"
echo "› opening $DMG"
open "$DMG"
echo "Drag Gameplan Dev to Applications, choose Replace, eject the disk, then open Gameplan Dev. It keeps its own data, apart from Gameplan."
