# DESIGN.md: fourpawscluj.ro

Visual and content spec for the site: `src/page.html` (home, RO and EN), `src/guide.html` with `src/pens.html` and `src/parks.html` (dog pens; parks; RO and EN) and `src/static/404.html`. Dan chose this look on 2026-12-27 from pictures; its mock is `own/fourpaws/look-b` in `~/Documents/dev/apps`.

## Idea in one line

"Cluj, văzut de la 30 cm": the city is painted on the ground and the animals stand on it, cut out, at their own height. Not a cream page with paw prints, rounded cards and a dog in a frame.

## Colors

The color says where the animal is.

| Token | Hex | Use |
|---|---|---|
| `--out` | `#CBF595` | outside: walks, parks, walk prices |
| `--grass` | `#D3F5A4` | ground behind the painted map while it loads |
| `--home` | `#FFAE4A` | at home: visits, visit prices |
| `--sky` | `#93D6F3` | the end of a page: feedback, last call |
| `--olive` | `#1B2F04` | text, and the dark ground (pens, report, footer) |
| `--lime` | `#C1F585` | headings, links and icons on olive; dog pen paws |
| `--orange` | `#FF8200` | the WhatsApp button and what is chosen on the map; always with olive text |

Reading sections (about, before you book, questions, pens list) are white. Light theme only. Text is olive on every light ground, white or lime on olive; no gray.

## Typography

Self-hosted in `src/static/fonts/` (woff2, only the Romanian and English letters, with ő, ó and á in all but `display`, 59 KB for all four, preloaded): `display` is Bricolage Grotesque condensed (width 75, weight 800) for H1, H2 and price figures; `title` is Bricolage Grotesque 800 for H3, the logo and small prices; `text` and `bold` are DM Sans 400 and 700. While they load, the phone's own font is stretched to the same width (`Fallback`, `Fallback Condensed`), so nothing moves. A character outside the subset needs new files from Google Fonts (`&text=`; `title` is the cut `opsz,wght@24,800`).

| Role | Size |
|---|---|
| H1 | 20vw on a phone (two lines), up to 180px on a computer |
| H2 | `clamp(50px, 6.2vw, 92px)`, line-height .9 |
| H3 | 21px (28px for the price lists on a computer) |
| Price figure | 40px, 56px on a computer |
| Body | 17px, 18px on a computer; lead 18px / 20px |

## Shapes and parts

- **Painted fields** (`.paint` with `.out-f`, `.home` or `.sky`): flat color, uneven pigment (`pool.webp`), and a wet, wandering upper edge (`edge-*.webp`) that lies over the section before it, which leaves 84 to 150px of room at its foot. Never a rounded colored card.
- **Cut-outs** (`<x-pic>`, built into a `<picture>` with AVIF and WebP): animals and Emilia with no frame and no shadow. The five animals of the visits section keep their real sizes beside each other.
- **Photos** in a frame: radius 14px; Emilia's in "Despre mine" are square with no radius.
- **Buttons** (`.btn`): 52px high, full round. `.hot` orange is WhatsApp in general and "Vreau plimbarea asta"; `.dark` olive is for one thing (a visit, a park on the parks page) and for the way from the pens page to the parks; `.lime` is the way to a guide page, on olive only; `.ring` outline is for Facebook.
- **Bar** (`.bar`): on a phone and a tablet fixed at the foot: Emilia's face, WhatsApp with the number, call. On a computer it is a pill at the lower right that comes in after the first screen.
- **Lines**: dotted orange is a walk on the map. Under a price, the olive line is as long as the time (1.9px a minute; dots for "oră în plus").
- **Focus**: 3px olive outline, lime on olive.
- **Touch**: 44px at least.

## Home page, top to bottom

1. **First screen** (`.stage`): the map, H1, the dog with its leash, the cat, and two doors: walks (olive) and visits (orange), each with "de la 40 lei pentru 30 de minute". The dog stands on the walks door, the cat on the visits door. The introduction follows under it on a phone and stands under the H1 on a computer.
2. **"Traseele noastre"** (`#map`), see Map. Under it on olive: the button "Toate parcurile, pe cartiere" to the parks page, what the pens are, the link to the pens page on its own line (regular weight), and all pens by name, each linking to its place on that page.
3. **Report** (olive): a sample WhatsApp message, labelled as an example. No route map or distance: there is no GPS tracking.
4. **Home visits** (`#vizite`): the five animals, text, "Vreau o vizită" with the starting price beside it, the checklist.
5. **About** (`#despre`): Emilia's photos, bio and experience.
6. **Prices** (`#preturi`): walks on green, visits on orange; side by side on a computer.
7. **Before you book** (`#rezervare`). Left out on purpose: last-minute and holiday fees (none), a leash-only rule (not until there are clients), boarding (not offered).
8. **Feedback, "Părerea ta"** (`#parerea-ta`): a client's own message as a picture (`review-otis-titi.webp`, slide 5 of the Four Paws carousel about Otis and Țiți; its words are the alt text, translated on the English page), framed, full width on a phone and at most 440px; then one sentence and a button to the review tab of the Facebook page (`FB_REVIEW` in `tools/build.py`). Only real messages from clients: no invented reviews, no stars, no rating data for Google.
9. **End**: "Un mesaj pe WhatsApp și pornim." with Emilia, then the footer: Instagram and LinkedIn, phone, pens page, parks page, OpenStreetMap credit (required by the license), Northdan.

## Dog pens page

`/tarcuri-caini-cluj/` (EN `/en/dog-parks-cluj/`), made to be found for "țarc câini Cluj" and "unde plimb câinele Cluj": breadcrumb, H1, one paragraph on green; the same map, where a tap jumps to the pen in the list below, or to the park on the parks page; pens by neighborhood with Google Maps links ("poziție aproximativă" for the 3 from the Primăria list only); a button to the parks page; 3 questions; the end with the dog. Only facts from `src/pens.json` and `src/spots.json`: no rules, opening hours or amenities nobody checked.

## Parks page

`/parcuri-caini-cluj/` (EN `/en/parks-for-dog-walks-cluj/`), made to be found for "parcuri câini Cluj": breadcrumb, H1, one paragraph on green; the home page's map with all parks and no pens, where a tap opens the same card (text only); the names stand without "Parcul" and without price, and only where they fit (every dot opens its card, which has the full name); a button to the pens page and one line that dogs walk on a leash; all parks by neighborhood in columns, each with one or two true lines, price, the line as long as the time, and its own WhatsApp message; 3 questions; the end with the dog. No photos of parks here: the site's park photos are AI and would show a named place that does not look so.

## Map

- **One picture, two ways**: `map-*.{avif,webp}` is painted once from OpenStreetMap data (`src/map-base.svg`, `tools/map/bake.mjs`). From 640px up it lies north up. On a phone it is turned a quarter with CSS (west at the top, north at the right), so the Someș runs down the screen and the whole city fits one screen.
- **Marks** are HTML buttons over the picture. Each carries its place in map units (`--x`, `--y` for a phone, `--tx`, `--ty` for a tablet, `--wx`, `--wy` for a computer) and CSS turns it into pixels for each view (`--u` is the size of one unit). On the home page and the pens page a park shows its name, length and price at all times; where the name stands is `home` in `src/spots.json`, for phone, tablet and computer: r, l, u (right and higher), b (below), t (above), e (below, to the left). On the parks page `name_sides` in `tools/build.py` finds the places by itself, for the narrowest screen of each view, and leaves out a name that does not fit.
- **Beyond the edge**: Pădurea Clujenilor lies north-east of what a phone or a tablet shows, and on the parks page Parcul Iris lies just north of what a phone shows. There an arrow stands at the edge instead of a dot (`edge`); the computer shows the park itself. Showing it on the phone would shrink the whole map by a fifth.
- **Dog pens**: 16 lime paws. `pen_places` in `tools/build.py` moves a paw as little as needed so that it is off the names and a finger hits it alone; the build stops if there is no room. The exact place is the Google Maps link.
- **Tap or click**: a small white card in the map beside the mark: photos (slide sideways), name, tags, price, "Vreau plimbarea asta"; the description too from 640px up. A pen's card has text only. Closes with ×, Esc, another mark, a second tap on the same mark, or when the map leaves the screen.
- **Nothing follows the height of the window**: the bars of a browser shrink on scroll, and inside Messenger, Instagram or Facebook the window itself grows then, `svh` too. The first screen and the 404 page keep the height of the first draw (`--sh`, `--h`), an open card keeps its place, and all measure again only when the width changes. A new part never uses `vh`, `svh`, `dvh` or a resize listener without this. Only the bar at the foot moves with the window.
- **The page never moves by itself**: no double-tap zoom on the map and the card (iOS moves the page with it; pinch still zooms), and a finger sliding on the card does not scroll the page behind it.
- **Motion**: the walks draw themselves when the map comes on screen, then an orange paw walks each one (it stands still off screen). The only other motion is the dog's short step forward on load. With `prefers-reduced-motion` nothing moves.
- **Spots**, public places only, never a home address (the main ones; the parks page has 17 more, see `src/spots.json`):

| Spot | Length | Price | Tags |
|---|---|---|---|
| Parcul Central | 30 min | 40 lei | lac, alei umbrite, câini mici și seniori |
| Parcul Babeș | 60 min | 60 lei | alei lungi, lângă Someș, intrare cu bilet |
| Parcul Feroviarilor | 30 min | 40 lei | lângă Someș, aproape de centru |
| Parcul Armătura | 30 min | 40 lei | lângă Someș, copaci tineri |
| Iulius Parc | 30 min | 40 lei | lac, teren plat, în lesă |
| Parcul Aurel Vlaicu | 60 min | 60 lei | lângă Expo Transilvania, tură lungă |
| Parcul Detunata | 30 min | 40 lei | umbră, liniștit, câini mici și seniori |
| Parcul Colina | 30 min | 40 lei | pajiști deschise, teren în pantă |
| Malul Someșului | 60 min | 60 lei | pe malul râului, dus-întors, câini energici |
| Parcul Tineretului - Pădurea Clujenilor | 60 min | 60 lei | 21 de hectare, liniștit, puțină umbră |

  City only: Dan does not walk in Hoia or Făget forests (2026-11-04). "Malul Someșului" is an open path, so its paw goes out and back. Park texts live in `src/spots.json`.

## Content

- **Contact**: phone and WhatsApp **0746 048 445**; link `https://wa.me/40746048445?text=…`. Always write the number in full so visitors can read it and copy it. The general buttons (nav, hero, floating, dog pens page box) open with „Bună ziua! Aș vrea o întâlnire pentru a discuta despre animalul meu."; a button that belongs to one thing (a park, a pen, a home visit) keeps its own message.
- **Location**: only "Cluj-Napoca". No street, no neighborhood of the walker, no home.
- **Prices** (pickup and drop-off included; travel in Cluj-Napoca and Florești included; outside them, e.g. Apahida or Luna, +30 lei for every 10 km, set by Emilia on 2026-11-05):

| RO | EN | Price | Note |
|---|---|---|---|
| Prima plimbare | Trial walk | 30 lei | 30 min, ca să ne cunoaștem |
| Plimbare scurtă | Short walk | 40 lei | 30 min |
| Plimbare lungă | Long walk | 60 lei | 60 min |
| Tura mare | Big walk | 80 lei | 90 min prin parcuri, pentru câinii energici |
| Pachet 10 plimbări | 10-walk pack | 350 lei | 10 × 30 min, economisești 50 lei |

  Home visits (any pet; set by Emilia on 2026-11-05). Brushing and cutting out matted fur for cats and dogs are included in every visit price:

| RO | EN | Price | Note |
|---|---|---|---|
| Vizită scurtă | Short visit | 40 lei | 30 min |
| Vizită de o oră | One-hour visit | 60 lei | o vizită pe zi, 60 min |
| 2 vizite pe zi | 2 visits a day | 100 lei | câte o oră, dimineața și seara |
| Oră în plus | Extra hour | 20 lei | pentru o vizită mai lungă de o oră |

  Walk prices set from Cluj prices on 2026-11-04: 30 min at 30–50 lei, 60 min at 50–70 lei. Dan may change them.
- **Tone**: warm, short, direct; second person singular ("câinele tău"). Romanian first; English is a full translation, not a summary.

## Photos

- **Cut-outs**: masters in `src/cutouts/` (not published), published sizes in `src/static/img/cut/` by `tools/images/cutouts.sh`. The six animals are AI (gpt-image-2, `tools/images/generate_cutouts.py`, made from the site's own AI photos of the same animals). `emilia` is her real photo `emilia-1` with the background taken away; face, pose and dog are untouched. A new one from a real photo: `swift tools/images/cut.swift in.jpg out.png` (macOS), `node tools/images/clean.mjs <dir>`, then `cutouts.sh`.
- **Emilia**: `emilia-1..4.webp`, her real photos, edited on 2026-11-05 at Dan's request (clothes olive, logos removed, backgrounds cream and green; face, pose and animals kept). Metadata stripped. Never an AI-made photo of her from nothing.
- **Parks**: `{park}-1…3.webp`, AI photos of one golden-red English Cocker Spaniel with an olive-green harness and leash (`tools/images/generate.py`), 720px square. Replace them with real photos from the walks under the same names: an AI photo read as a real client costs trust if found out.
- `hero.webp` and `pet-*.webp` are no longer on a page; they stay published because the Four Paws posts in content-engine and image search use them.
- Framed photos load lazily, each with a tiny blurred preview (`tools/images/previews.py`).

## Speed and access

- The first screen on a phone loads about 310 KB before compression (dog 59 KB, map 44 KB, fonts 59 KB) and paints its largest part in under 2 s on slow 4G; layout shift is 0. Every published picture is under 120 KB.
- No framework; one small inline script, plus the GoatCounter visit counter (no cookies).
- No horizontal scroll from 320px up. Text contrast at least 4.5:1. Every control reachable by keyboard with a name.
