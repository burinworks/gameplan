#!/usr/bin/env bash
set -euo pipefail

repo="${REPO:-burinworks/gameplan}"
me="$(gh api user -q .login)"
me_id="$(gh api user -q .id)"
api() { gh api -H "Accept: application/vnd.github+json" "$@"; }

echo "› branches test and beta"
main_sha="$(api "repos/$repo/git/ref/heads/main" -q .object.sha)"
for b in test beta; do
  if api "repos/$repo/git/ref/heads/$b" >/dev/null 2>&1; then echo "  $b exists"; else api "repos/$repo/git/refs" -f "ref=refs/heads/$b" -f "sha=$main_sha" >/dev/null && echo "  created $b"; fi
done

ruleset() {
  local name="$1" branch="$2" methods="$3" linear="$4"
  local rules='[{"type":"deletion"},{"type":"non_fast_forward"},
    {"type":"pull_request","parameters":{"required_approving_review_count":0,"dismiss_stale_reviews_on_push":false,"require_code_owner_review":false,"require_last_push_approval":false,"required_review_thread_resolution":false,"allowed_merge_methods":'"$methods"'}},
    {"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":false,"required_status_checks":[{"context":"Build & test"}]}}'
  [ "$linear" = yes ] && rules="$rules"',{"type":"required_linear_history"}'
  rules="$rules]"
  local body
  body="$(printf '{"name":"%s","target":"branch","enforcement":"active","conditions":{"ref_name":{"include":["refs/heads/%s"],"exclude":[]}},"rules":%s}' "$name" "$branch" "$rules")"
  local id
  id="$(api "repos/$repo/rulesets" -q ".[] | select(.name == \"$name\") | .id" || true)"
  if [ -n "$id" ]; then
    printf '%s' "$body" | api --method PUT "repos/$repo/rulesets/$id" --input - >/dev/null && echo "  updated $name"
  else
    printf '%s' "$body" | api --method POST "repos/$repo/rulesets" --input - >/dev/null && echo "  created $name"
  fi
}
echo "› rulesets"
ruleset "test" test '["squash","rebase"]' yes
ruleset "beta" beta '["merge"]' no
ruleset "main" main '["merge","squash"]' no

echo "› environments"
api --method PUT "repos/$repo/environments/beta" >/dev/null && echo "  beta"
printf '{"reviewers":[{"type":"User","id":%s}]}' "$me_id" | api --method PUT "repos/$repo/environments/stable" --input - >/dev/null && echo "  stable (waits for $me)"

echo "› let Actions open pull requests"
api --method PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true >/dev/null || echo "  ! refused: turn on 'Allow GitHub Actions to create and approve pull requests' in the organization settings"

echo "› gh-pages with the update feeds"
if api "repos/$repo/git/ref/heads/gh-pages" >/dev/null 2>&1; then
  echo "  gh-pages exists"
else
  blob="$(api "repos/$repo/git/blobs" -f content="" -f encoding=utf-8 -q .sha)"
  tree="$(api "repos/$repo/git/trees" -f "tree[][path]=.nojekyll" -f "tree[][mode]=100644" -f "tree[][type]=blob" -f "tree[][sha]=$blob" -q .sha)"
  commit="$(api "repos/$repo/git/commits" -f message="gh-pages: update feeds" -f "tree=$tree" -q .sha)"
  api "repos/$repo/git/refs" -f ref=refs/heads/gh-pages -f "sha=$commit" >/dev/null && echo "  created gh-pages"
fi
if api "repos/$repo/pages" >/dev/null 2>&1; then
  echo "  Pages already on"
else
  printf '{"source":{"branch":"gh-pages","path":"/"}}' | api --method POST "repos/$repo/pages" --input - >/dev/null && echo "  Pages on"
fi

echo "› pull requests target test by default"
api --method PATCH "repos/$repo" -f default_branch=test >/dev/null && echo "  default branch: test"

echo
echo "Done. Still to do by hand: set the update-signing secret:"
echo "  gh secret set TAURI_SIGNING_PRIVATE_KEY --repo $repo < ~/.tauri/gameplan.key"
