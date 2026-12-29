---
paths:
  - "src/static/img/**"
  - "src/static/*.png"
  - "src/static/favicon.*"
  - "src/cutouts/**"
  - "src/previews.json"
  - "tools/images/**"
  - "tools/icons/**"
---

# Photos, cut-outs and icons

What a picture may show, and which are real or AI, is in `DESIGN.md`, Photos.

- **Size**: photos WebP/AVIF under 120 KB, lazy below the hero. Strip the metadata (EXIF GPS shows where a photo was taken).
- **Photos**: `src/static/img/{hero,<park>-1..3}.webp`, made by `tools/images/generate.py` (gpt-image-2; key `OPENAI_API_KEY`, Dan uses the one in `~/Documents/dev/products/resortbuggy/.env`). Real photos replace them under the same names.
- **Previews**: every photo has a tiny blurred preview in `src/previews.json` (made by `python3 -I tools/images/previews.py`, needs `cwebp`); the build puts it behind each `<img src="/img/…">` and the map's card sets it in JS, so a photo still loading shows its preview, not an empty box. Rerun the script after adding or replacing a photo; the build stops if a preview is missing.
- **Cut-outs**: animals and Emilia are `<x-pic src="cut/<name>" widths="…" sizes="…">` in the templates; the build makes a `<picture>` of it. Masters in `src/cutouts/`, sizes by `bash tools/images/cutouts.sh`.
- **Icons**: the tab icon and home-screen icons come from `src/static/favicon.svg` and `tools/icons/square.svg` via `rsvg-convert` (Homebrew `librsvg`).
- **Share picture**: `src/static/og-image.png` is a 1200×630 screenshot of `tools/icons/og.html`.
