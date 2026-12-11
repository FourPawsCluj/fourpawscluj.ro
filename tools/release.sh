#!/bin/bash
# Release fourpawscluj.ro: push main, wait for the GitHub Pages run of that commit, then tell IndexNow and start the
# page-posts automation (both never fatal: the site is already live).
#
#   tools/release.sh             push, watch the Pages run (green or the release fails), then the two kit lines
#   tools/release.sh --dry-run   build and say what a release would do; no push, no notice
#
# The release is a push to main: .github/workflows/pages.yml builds with `python3 -I tools/build.py` and publishes
# _site/. tools/build.py writes no build id, so the proof that the new version is live is the green workflow run of
# this exact commit, then the live home page answering.
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1
DOMAIN=fourpawscluj.ro
WORKFLOW=pages.yml
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

fail() { echo "✗ $*" >&2; exit 1; }

# tools/build.py needs Python 3.12 or newer (the workflow uses 3.12): pick one before anything else
PY=""
for c in python3.14 python3.13 python3.12 python3; do
  command -v "$c" >/dev/null 2>&1 || continue
  "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' && { PY="$c"; break; }
done
[ -n "$PY" ] || fail "no python3 of version 3.12 or newer on PATH (tools/build.py needs it): install one (brew install python@3.12) and run again"

[ "$(git branch --show-current)" = main ] || fail "release from the main branch (now on $(git branch --show-current))"

echo "▶ 1/4 build check (the workflow runs the same build)"
"$PY" -I tools/build.py >/dev/null || fail "tools/build.py failed: not pushing"
[ -f _site/index.html ] && [ -f _site/sitemap.xml ] || fail "_site is incomplete: not pushing"

SHA="$(git rev-parse HEAD)"
if [ "$DRY" = 1 ]; then
  echo "▶ --dry-run: a real run would now"
  echo "   push main ($(git rev-list --count origin/main..HEAD) commit(s) ahead of origin/main), commit $SHA"
  echo "   wait for the $WORKFLOW run of $SHA and watch it with gh run watch --exit-status"
  echo "   wait for https://$DOMAIN/ to answer, then run seo/kit/indexnow.mjs and seo/kit/social.mjs now"
  node seo/kit/indexnow.mjs --dry-run || true
  exit 0
fi

echo "▶ 2/4 pushing main"
git push origin main || fail "git push failed"

echo "▶ 3/4 waiting for the $WORKFLOW run of $SHA"
RUN=""
for _ in $(seq 1 30); do
  RUN="$(gh run list --workflow "$WORKFLOW" --commit "$SHA" --limit 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null)"
  [ -n "$RUN" ] && break
  sleep 5
done
[ -n "$RUN" ] || fail "no $WORKFLOW run for $SHA after 150 s: look at the repo's Actions tab"
gh run watch "$RUN" --exit-status --interval 10 || fail "the Pages run $RUN failed: the site was not updated (gh run view $RUN --log-failed)"

echo "▶ 4/4 checking the live site, then the notices (never fatal: the release is already live)"
for _ in $(seq 1 18); do
  curl -fsS -o /dev/null -H 'cache-control: no-cache' "https://$DOMAIN/?$(date +%s)" && LIVE=1 && break
  sleep 10
done
[ "${LIVE:-0}" = 1 ] || { echo "the live site did not answer within 3 minutes after the green run"; exit 1; }
echo "✓ live: https://$DOMAIN/ (run $RUN)"
node seo/kit/indexnow.mjs || echo "IndexNow failed: the release is fine; the next release sends the same pages again"
node seo/kit/social.mjs now || echo "Page posts not started: the daily page-posts run picks the new pages up"
exit 0
