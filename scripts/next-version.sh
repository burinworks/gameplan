#!/usr/bin/env bash
set -euo pipefail

kind="${1:-}"
case "$kind" in beta | stable) ;; *) echo "usage: next-version.sh beta|stable" >&2; exit 2 ;; esac

floor="$(tr -d '[:space:]' < VERSION)"
sorted() { sed 's/^v//' | sort -t. -k1,1n -k2,2n -k3,3n; }
tags="$(git tag -l 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' || true)"
newest_any="$(printf '%s\n' "$tags" | grep . | sorted | tail -1 || true)"
newest_stable="$(printf '%s\n' "$tags" | grep -E '\.0$' | sorted | tail -1 || true)"

if [ "$kind" = beta ]; then last="$newest_any"; else last="$newest_stable"; fi
if [ -n "$last" ] && git diff --quiet "v$last" HEAD --; then exit 0; fi

above() { [ "$(printf '%s\n%s\n' "$1" "$2" | sorted | tail -1)" = "$1" ] && [ "$1" != "$2" ]; }

base="${newest_any:-}"
if [ "$kind" = beta ]; then
  IFS=. read -r x y z <<<"${base:-$floor}"
  echo "v$x.$y.$((z + 1))"
else
  if [ -z "$base" ]; then echo "v$floor"; exit 0; fi
  IFS=. read -r x y _ <<<"$base"
  next="$x.$((y + 1)).0"
  if above "$floor" "$base" && [ "${floor##*.}" = 0 ]; then next="$floor"; fi
  echo "v$next"
fi
