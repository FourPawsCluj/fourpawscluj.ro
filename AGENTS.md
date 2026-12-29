# fourpawscluj.ro

**Agents and procedures: read `TEAM.md` and `clients/fourpaws/` in the content-engine project.** Everything used to produce
content is there, and anything new you download or learn for content is saved there. This project holds only the website: its
pages, design, map and release.

Website for dog walking and pet home visits (cats, birds, rabbits, hamsters, reptiles) in Cluj-Napoca: the home page, whose "Despre mine" section presents Emilia, and two guide pages (dog pens, parks), all in Romanian and English. Visitors book by WhatsApp; there is no form, no account, no backend. Hosted on GitHub Pages at https://fourpawscluj.ro.

## Read the file for your task

| Before you | Read |
|---|---|
| change any text or anything visible (colors, type, page order, map behavior, prices, copy) | `DESIGN.md` |
| edit a page, its layout, script or motion, or the build script (`src/*.html`, `tools/build.py`) | `.claude/rules/site-pages.md` |
| add, remove or change a park or a dog pen, its text or its place, or redraw the map (`src/spots.json`, `src/pens.json`, `tools/map/`) | `.claude/rules/parks-and-map.md` |
| add, replace or remake a photo, a cut-out animal, an icon or the share picture (`src/static/img/`, `src/cutouts/`, `tools/images/`, `tools/icons/`) | `.claude/rules/photos-and-icons.md` |
| work on search, keywords, indexing, the weekly search loop, or posts about a page or an article (`seo/`, `social/`) | `.claude/rules/search-and-posts.md` |

## Build and preview

Plain static HTML + CSS + one small inline vanilla JS script. No framework, no npm. One Python script (stdlib only, Python 3.12 or newer) builds the site into `_site/`; a fresh workspace needs no install and no `.env`:

```bash
python3 -I tools/build.py                                # → _site/: home, dog pens and parks pages (RO + EN), sitemap.xml + src/static/*
python3 -m http.server 8765 --bind 127.0.0.1 --directory _site   # preview at http://127.0.0.1:8765/
```

`_site/` is never committed; GitHub Actions builds it.

## Rules the site must keep

- **Location**: write only "Cluj-Napoca" (and "Florești" as a place where travel is free). No street, address or home location anywhere: text, map, structured data or photo metadata (strip EXIF GPS from photos).
- **Contact**: phone and WhatsApp `0746 048 445`; links `https://wa.me/40746048445?text=<url-encoded message>` and `tel:+40746048445`. Every booking button opens WhatsApp with a message already filled in.
- **Prices** are in two places that must agree: the price lists in `src/page.html` and `PRICES` in `tools/build.py` (structured data for Google).
- **Map credit**: the footer keeps the © OpenStreetMap contributors link; the map data license requires it.
- **No Google Analytics** by design: GoatCounter counts visits without cookies, so there is no cookie banner.

## Check before pushing

At 1360px, 768px, 390px and 320px wide, on `/`, `/tarcuri-caini-cluj/`, `/parcuri-caini-cluj/` and their English pages: no horizontal scroll, walks draw, every park and pen opens its card and the page does not move, WhatsApp links carry the right language, no console errors.

## Deploy

A push to `main` publishes the site (`.github/workflows/pages.yml` runs the build and publishes `_site/`), so release with `tools/release.sh` from the `main` branch; `--dry-run` builds and says what it would do. It:

1. pushes `main` and waits for the Pages run of that commit (`gh run watch --exit-status`; a red run fails the release). `tools/build.py` writes no build id, so the green run of the commit is the proof;
2. checks the live home page answers;
3. runs `node seo/kit/indexnow.mjs` and `node seo/kit/social.mjs now` (a failure of either only prints a line).

In the repo's Settings → Pages, "Source" must be set to **GitHub Actions**, and the custom domain to `fourpawscluj.ro` with HTTPS enforced.

## Where a new rule goes

- About one area: the rules file of that area in the table above. A new file only for a new area with more than a few rules: `.claude/rules/<topic>.md` with a `paths:` list that matches tracked files, plus a row in the table (Codex, Gemini and Hermes find the files only through it).
- A procedure needed sometimes: `.claude/skills/<name>/SKILL.md`, named in the table.
- How the site looks and what it says: `DESIGN.md`.
- Here, only what every session needs. When a rule changes, rewrite the old text; never keep both.
