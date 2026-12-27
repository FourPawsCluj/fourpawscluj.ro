#!/bin/bash
# The cut-out animals and Emilia for the page: src/cutouts/<name>.webp (the masters, not published) → small AVIF + WebP
# files in src/static/img/cut/<name>-<width>.{avif,webp}. The widths are the ones src/page.html and src/guide.html name.
#   bash tools/images/cutouts.sh          needs cwebp, dwebp and avifenc (Homebrew `webp`, `libavif`)
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=src/static/img/cut; TMP="$(mktemp -d)"; trap 'rm -r "$TMP"' EXIT
mkdir -p "$OUT"
while read -r name widths; do
  for w in $widths; do
    dwebp -quiet "src/cutouts/$name.webp" -resize "$w" 0 -o "$TMP/$name-$w.png"
    cwebp -quiet -q 78 -alpha_q 85 -m 6 "$TMP/$name-$w.png" -o "$OUT/$name-$w.webp"
    avifenc -q 58 --qalpha 75 -s 4 -j 4 "$TMP/$name-$w.png" "$OUT/$name-$w.avif" >/dev/null
  done
done <<'LIST'
dog 480 600 728
cat 230 320 420
bird 210 380
rabbit 250 460
hamster 90 160
dragon 580 1000
emilia 480 697
LIST
ls -l "$OUT" | awk 'NR>1{printf "%s %d KB\n", $9, $5/1024}'
