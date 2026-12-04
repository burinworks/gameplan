#!/usr/bin/env bash
# Runs the single-executable engine on a temp DB and checks it answers, serves the UI and cleans up engine.json.
# Usage: bash scripts/smoke-engine.sh [path-to-binary]
set -euo pipefail
cd "$(dirname "$0")/.."
bin="${1:-src-tauri/binaries/gameplan-engine-aarch64-apple-darwin}"
port="${SMOKE_PORT:-4799}"
version="$(node -p "require('./package.json').version")"
[ -x "$bin" ] || { echo "smoke FAIL: no engine binary at $bin (run npm run engine:build)"; exit 1; }
tmp="$(mktemp -d)"
pid=""
trap 'kill "$pid" 2>/dev/null || true; rm -rf "$tmp"' EXIT
GAMEPLAN_DB="$tmp/g.db" GAMEPLAN_PORT="$port" GAMEPLAN_UI="$PWD/dist/ui" "$bin" >"$tmp/out.log" 2>"$tmp/err.log" &
pid=$!
fail() { echo "smoke FAIL: $1"; echo "--- stdout"; cat "$tmp/out.log"; echo "--- stderr"; cat "$tmp/err.log"; exit 1; }
for _ in $(seq 1 50); do grep -q '^GAMEPLAN_READY ' "$tmp/out.log" && break; sleep 0.2; done
grep -q '^GAMEPLAN_READY ' "$tmp/out.log" || fail "no GAMEPLAN_READY line within 10s"
curl -s "127.0.0.1:$port/api/info" | grep -q "\"version\":\"$version\"" || fail "/api/info has no version $version"
curl -s "127.0.0.1:$port/" | grep -q '<div id="root">' || fail "/ does not serve the UI"
[ -f "$tmp/engine.json" ] || fail "engine.json missing"
kill -TERM "$pid"
code=0
wait "$pid" || code=$?
[ "$code" = 0 ] || fail "exit code $code after SIGTERM"
[ ! -f "$tmp/engine.json" ] || fail "engine.json still there after SIGTERM"
echo "smoke ok"
