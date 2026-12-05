#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

APP_ID="dev.gameplan.app"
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

echo "› building Gameplan.app"
npm run app:build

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

in_repo() {
  [ "$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$PWD" ]
}
dev_pids=""
for pid in $(pgrep -f "tsx watch src/server/main.ts" || true) $(lsof -tnP -iTCP:4747 -sTCP:LISTEN 2>/dev/null || true); do
  in_repo "$pid" && dev_pids="$dev_pids $pid $(ps -o ppid= -p "$pid" | tr -d ' ')"
done
for pid in $dev_pids; do
  case "$(ps -o command= -p "$pid" 2>/dev/null)" in
    *"npm run dev"* | *"tsx watch src/server/main.ts"* | *"src/server/main.ts"*) kill -TERM "$pid" 2>/dev/null && echo "› stopped the repo dev engine (process $pid); the app needs port 4747" ;;
  esac
done

DMG="$(ls -t "$DMG_DIR"/Gameplan_*.dmg | head -1)"
echo "› opening $DMG"
open "$DMG"
echo "Drag Gameplan to Applications, choose Replace, eject the disk, then open Gameplan."
