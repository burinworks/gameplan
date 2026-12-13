#!/usr/bin/env bash
set -euo pipefail

ref="${TEST_REF:-origin/test}"
if git rev-parse --verify -q "$ref^{commit}" >/dev/null; then
  git rev-list --first-parent --count "$(git merge-base HEAD "$ref")"
else
  git rev-list --first-parent --count HEAD
fi
