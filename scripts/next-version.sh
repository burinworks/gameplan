#!/usr/bin/env bash
set -euo pipefail

kind="${1:-}"
case "$kind" in beta | stable | hotfix) ;; *) echo "usage: next-version.sh beta|stable|hotfix" >&2; exit 2 ;; esac

floor="$(tr -d '[:space:]' < VERSION)"
sorted() { sed 's/^v//' | sort -t. -k1,1n -k2,2n -k3,3n; }
tags="$(git tag -l 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' || true)"
newest_any="$(printf '%s\n' "$tags" | grep . | sorted | tail -1 || true)"
newest_stable="$(printf '%s\n' "$tags" | grep -E '\.0$' | sorted | tail -1 || true)"

if [ "$kind" = hotfix ]; then
  [ -n "$newest_stable" ] || { echo "no stable release to hotfix" >&2; exit 1; }
  IFS=. read -r x y _ <<<"$newest_stable"
  z="$(printf '%s\n' "$tags" | grep -E "^v$x\.$y\.[0-9]+$" | sorted | tail -1 | cut -d. -f3)"
  echo "v$x.$y.$((z + 1))"
  exit 0
fi

if [ "$kind" = beta ]; then last="$newest_any"; else last="$newest_stable"; fi
if [ -n "$last" ] && git diff --quiet "v$last" HEAD -- . ':(exclude)site' ':(exclude).github'; then exit 0; fi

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
