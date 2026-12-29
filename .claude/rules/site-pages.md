---
paths:
  - "src/*.html"
  - "src/static/404.html"
  - "tools/build.py"
---

# Pages and the build script

## Files

- `src/page.html`: the one template of the home page for both languages. Text is written `{{Romanian||English}}` (works in text, attributes and the CSS); `@@NAME@@` marks values `tools/build.py` fills in (map walks and marks, links, JSON-LD).
- `src/guide.html`: the frame of the two guide pages. It takes its fonts, CSS, icons and the bar at the foot from `src/page.html`. Each page is one file: lines `name: text` for the title, description, H1 and first paragraph, an empty line, then `<main>`. The home page links to both from under the map and the footer, and they link to each other.
  - `src/pens.html`: the dog pens, `/tarcuri-caini-cluj/` and `/en/dog-parks-cluj/` (for searches like "țarc câini Cluj"): the map (still) and the pens by neighborhood with Google Maps links.
  - `src/parks.html`: all parks for a walk, `/parcuri-caini-cluj/` and `/en/parks-for-dog-walks-cluj/` (for searches like "parcuri câini Cluj"): the home page's map, card and script (`<!-- card -->`, `<!-- map script -->` in `src/page.html`) with every park, then the parks by neighborhood.
- `src/static/`: copied as is: icons, `og-image.png` (share preview), `site.webmanifest`, `robots.txt`, `404.html`, `CNAME`, `.nojekyll`.

The data and layers of the map are in `.claude/rules/parks-and-map.md`; how a picture stands in a template (`<x-pic>`, previews) is in `.claude/rules/photos-and-icons.md`.

## Rules

- **Motion lives on the map only** (walks drawing, walking paw) plus the dog's short step forward on load. With `prefers-reduced-motion` nothing moves.
- **Speed**: each page under 300 KB before photos (now ~80 KB); photos load lazily below the hero.
- **Visit counting**: `GOATCOUNTER` in `tools/build.py` holds the goatcounter.com account name. Empty means no counter. When set, every WhatsApp and phone link counts its clicks as `whatsapp<page path>` / `telefon<page path>`.
