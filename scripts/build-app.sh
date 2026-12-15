#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

export GAMEPLAN_CHANNEL="${CHANNEL:-local}"
newest_tag="$(git tag -l 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sed 's/^v//' | sort -t. -k1,1n -k2,2n -k3,3n | tail -1 || true)"
export GAMEPLAN_VERSION="${GAMEPLAN_VERSION:-${newest_tag:-$(tr -d '[:space:]' < VERSION)}}"
export GAMEPLAN_VERSION="${GAMEPLAN_VERSION#v}"
export GAMEPLAN_BUILD="${GAMEPLAN_BUILD:-$(bash scripts/build-number.sh)}"
export GAMEPLAN_COMMIT="${GAMEPLAN_COMMIT:-$(git rev-parse --short=7 HEAD)}"
export GAMEPLAN_PR="${GAMEPLAN_PR:-}"
export GAMEPLAN_UPDATER_PUBKEY="${GAMEPLAN_UPDATER_PUBKEY:-$(cat src-tauri/updater.pub 2>/dev/null || true)}"

node scripts/channel.mjs src-tauri/tauri.channel.json
npm run engine:build
if [ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ] || ! grep -q '"updater"' src-tauri/tauri.channel.json; then
  npx tauri build --config src-tauri/tauri.channel.json "$@"
else
  echo "› no TAURI_SIGNING_PRIVATE_KEY: building without update artifacts"
  npx tauri build --config src-tauri/tauri.channel.json --config '{"bundle":{"createUpdaterArtifacts":false}}' "$@"
fi
