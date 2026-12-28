# fourpawscluj.ro

**Agents and procedures: read `TEAM.md` and `clients/fourpaws/` in the content-engine project.** Everything used to produce
content is there, and anything new you download or learn for content is saved there. This project holds only the website: its
pages, design, map and release.

One-page website for dog walking and pet home visits (cats, birds, rabbits, hamsters, reptiles) in Cluj-Napoca; the "Despre mine" section presents Emilia. Visitors book by WhatsApp; there is no form, no account, no backend. Hosted on GitHub Pages at https://fourpawscluj.ro.

Before any visual or text change, read `DESIGN.md`: it holds the colors, type, page order, map behavior, prices and copy.

## How the site is made

Plain static HTML + CSS + one small inline vanilla JS script. No framework, no npm. One Python script (stdlib only) builds the site into `_site/`:

```bash
python3 -I tools/build.py                                # → _site/index.html, _site/en/index.html, the dog pens page (RO + EN), sitemap.xml + src/static/*
python3 -m http.server 8765 --bind 127.0.0.1 --directory _site   # preview at http://127.0.0.1:8765/
```

- `src/page.html`: the one template for both languages. Text is written `{{Romanian||English}}` (works in text, attributes and the CSS); `@@NAME@@` marks values `tools/build.py` fills in (map walks and marks, links, JSON-LD).
- `src/guide.html`: the frame of the two guide pages. It takes its fonts, CSS, icons and the bar at the foot from `src/page.html`. Each page is one file: lines `name: text` for the title, description, H1 and first paragraph, an empty line, then `<main>`. The home page links to both from under the map and the footer, and they link to each other.
  - `src/pens.html`: the dog pens, `/tarcuri-caini-cluj/` and `/en/dog-parks-cluj/` (for searches like "țarc câini Cluj"): the map (still) and the pens by neighborhood with Google Maps links.
  - `src/parks.html`: all parks for a walk, `/parcuri-caini-cluj/` and `/en/parks-for-dog-walks-cluj/` (for searches like "parcuri câini Cluj"): the home page's map, card and script (`<!-- card -->`, `<!-- map script -->` in `src/page.html`) with every park, then the parks by neighborhood.
- `src/pens.json`: the 16 city dog pens shown as small paws on the map (OSM `leisure=dog_park` + the Primăria list). Optional `"notes": {"ro": …, "en": …}` per pen (fence, water, benches, shade, how busy, from Emilia's visits) shows under the pen on the dog pens page.
- Visit counting: `GOATCOUNTER` in `tools/build.py` holds the goatcounter.com account name (no cookies, so no cookie banner). Empty means no counter. When set, every WhatsApp and phone link counts its clicks as `whatsapp<page path>` / `telefon<page path>`.
- `src/spots.json`: all parks: name (`short` on the map), neighborhood (`area`), price, RO/EN length, tags, description, `in` when the WhatsApp message needs other words than "în <name>". `home` says where the name stands on the phone, tablet and wide map of the home page; on the parks page the build places the names itself (`name_sides`), without "Parcul", and leaves out those that do not fit. Only the main parks have `home`; those have a walk drawn, and their keys must match the routes in `tools/map/map.json` (the build stops if they differ). The others have `lat`, `lon` and `osm`. `edge`: the park is beyond the edge of that view's map, so an arrow stands there.
- A park goes on the parks page when it is public, has a name, is open today by OpenStreetMap plus a second source where there is one (city hall, local press), and has about 0.3 hectares or more, so a 30-minute walk fits in or around it. Dogs on a leash may go into any park in Cluj (Dan, 2026-12-28): a missing source about dogs keeps no park out, and the site never says that a sign forbids them. Every line about a park comes from a source; no data from Google Maps, and no photo on the parks page until there are real ones. Left out on 2026-12-28: Hoia and Făget (city parks only), Grădina Botanică and Parcul Etnografic (ticket), Baza Sportivă Gheorgheni and "La Terenuri" (their own rules forbid pets), Parcul Est, Parcul Bună Ziua and the park on Canalul Morii by Parcul Rozelor (not built or not open yet), Calvaria hill and the USAMV campus (private or university grounds), the small park by Baza Sportivă Unirea (land given to a private owner in court).
- `src/static/`: copied as is: icons, `og-image.png` (share preview), `site.webmanifest`, `robots.txt`, `404.html`, `CNAME`, `.nojekyll`.
- Prices are in two places that must agree: the price lists in `src/page.html` and `PRICES` in `tools/build.py` (structured data for Google).
- `_site/` is never committed; GitHub Actions builds it.

## Deploy

Release with `tools/release.sh` (from the `main` branch; `--dry-run` builds and says what it would do): it pushes `main`, waits for the Pages run of that commit (`gh run watch --exit-status`; a red run fails the release), checks the live home page answers, then runs `node seo/kit/indexnow.mjs` and `node seo/kit/social.mjs now` (a failure of either only prints a line). `tools/build.py` writes no build id, so the green run of the commit is the proof. The workflow `.github/workflows/pages.yml` runs the build and publishes `_site/`. In the repo's Settings → Pages, "Source" must be set to **GitHub Actions**, and the custom domain to `fourpawscluj.ro` with HTTPS enforced.

## Search and page posts

`seo/` is the shared search kit (`seo/kit/` is a pinned copy of `~/Documents/dev/seo-kit`: never edit it here; change the kit, then `node ~/Documents/dev/seo-kit/install.mjs <repo>`). Settings `seo/site.json`, keyword map `seo/keywords.tsv` (`node seo/kit/keywords-check.mjs`), weekly loop recipe `seo/kit/LOOP.md`. The weekly search loop is switched off on purpose and stays off (Dan, 2026-12-28; Orca automation `a5526908`, disabled). The release rules that follow apply only if Dan switches it on again. It then releases by itself: once its checks and the Opus review of each page pass, it merges its branch into `main`, runs `tools/release.sh` and checks the changed pages live (Dan's ruling, 2026-12-21). It stops at a ready branch only when a check or a review fails, or a sign-in or access screen blocks it. Copy rules for every title, description and post: this file and `DESIGN.md`.
- IndexNow: the key file is `src/static/<key>.txt` (key in `seo/site.json`); the release sends changed pages. No Google Analytics by design (GoatCounter, no cookie banner).
- Search Console (`gsc` in site.json) works only once the service account is Owner of the property `sc-domain:fourpawscluj.ro` (Dan's step); until then the daily indexing requests and the weekly loop's Search Console pull wait.
- Page and article posts: Four Paws is a client, so every post is a carousel from the Four Paws factory in Content Engine and passes the factory review; the page-posts automation never calls SocialKit itself. For each page `node seo/kit/social.mjs pending` lists (or the article named in `social.articles`) it adds one factory row: `cd ~/Documents/dev/content-engine && bash scripts/factory.sh fourpaws add --count 1 --hint "<page title>: <what the page states>; the caption ends with <page url>"`. `--topic` takes only an id of the factory's `make/topics.json` (dog-walks, home-visits, trust, bond, pet-behaviour, indoor-play), never a title: add it only when one fits, leave it out for the dog pens page. Only after the add printed "queued": a new page `node seo/kit/social.mjs record <url> posted`, an article `node seo/kit/social.mjs record <url> article --on <today>`; when the add fails record nothing, so the page stays pending. The factory queue starts by itself (no `start`). There is no "older page after 7 days" rule (kit 1.6.0): older pages go out only as articles, the ones named in `social.articles` (the dog pens page is the one Four Paws article; the home page is not, its posts already run as carousels). The carousel takes the next free factory slot, so a page post never pushes a carousel to a later day. `social/SOCIAL.md` stays the plan of the carousels.

## Rules the site must keep

- **Location**: write only "Cluj-Napoca" (and "Florești" as a place where travel is free). No street, address or home location anywhere: text, map, structured data or photo metadata (strip EXIF GPS from photos).
- **Contact**: phone and WhatsApp `0746 048 445`; links `https://wa.me/40746048445?text=<url-encoded message>` and `tel:+40746048445`. Every booking button opens WhatsApp with a message already filled in.
- **Map credit**: the footer keeps the © OpenStreetMap contributors link; the map data license requires it.
- **Motion lives on the map only** (walks drawing, walking paw) plus the dog's short step forward on load. With `prefers-reduced-motion` nothing moves.
- **Map layers**: the painted map is a still image (`src/static/img/paint/map-<width>.{avif,webp}`), drawn once from `src/map-base.svg` by `node tools/map/bake.mjs` (needs Chrome, playwright-core from a project named in `PLAYWRIGHT_DIR`, cwebp, avifenc), together with the paint edges and the pigment of the colored fields. Walks are an SVG on top, parks and pens are HTML buttons. After changing `src/map-base.svg` or `tools/map/map.json`, run `bake.mjs`; the build stops if the images are out of date.
- **Cut-outs**: animals and Emilia are `<x-pic src="cut/<name>" widths="…" sizes="…">` in the templates; the build makes a `<picture>` of it. Masters in `src/cutouts/`, sizes by `bash tools/images/cutouts.sh` (see DESIGN.md, Photos).
- **Speed**: each page under 300 KB before photos (now ~80 KB); photos WebP/AVIF under 120 KB, lazy below the hero.
- Photos: `src/static/img/{hero,<park>-1..3}.webp`, made by `tools/images/generate.py` (gpt-image-2; key `OPENAI_API_KEY`, Dan uses the one in `~/Documents/dev/products/resortbuggy/.env`). Real photos replace them under the same names.
- Every photo has a tiny blurred preview in `src/previews.json` (made by `python3 -I tools/images/previews.py`, needs `cwebp`); the build puts it behind each `<img src="/img/…">` and the map's card sets it in JS, so a photo still loading shows its preview, not an empty box. Rerun the script after adding or replacing a photo; the build stops if a preview is missing.

## Map data (`tools/map/`)

`tools/map/map.json` is committed, so the build never needs the internet. To change the map area or the parks:

```bash
tools/map/fetch.sh                                            # OpenStreetMap layers → tools/map/osm/ (gitignored)
python3 -I tools/map/gen.py tools/map/osm tools/map/map.json      # simplify into SVG paths + walk routes
node tools/map/bake.mjs                                            # draw the map images again
```

- `fetch.sh`: the Overpass server often answers "at capacity"; the script retries small queries, so give it a few minutes.
- `gen.py` holds the map area (`LON0…LAT1`) and the walk spots (`spots`). To add a main park: add it there with its exact OSM name, regenerate, then give the same key a `home` in `src/spots.json`. A park for the parks page alone needs only `src/spots.json`.

## Images

- Tab icon and home-screen icons come from `src/static/favicon.svg` and `tools/icons/square.svg` via `rsvg-convert` (Homebrew `librsvg`).
- `src/static/og-image.png` is a 1200×630 screenshot of `tools/icons/og.html`.

## Check before pushing

At 1360px, 768px, 390px and 320px wide, on `/`, `/tarcuri-caini-cluj/`, `/parcuri-caini-cluj/` and their English pages: no horizontal scroll, walks draw, every park and pen opens its card and the page does not move, WhatsApp links carry the right language, no console errors.
