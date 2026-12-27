# DESIGN.md: fourpawscluj.ro

Visual and content spec for the site. The approved look is `design/prototype.html` (map style C, watercolor). Open it in a browser next to this file: where the two disagree, this file wins and the prototype gets fixed.

Approved by Dan on 2026-11-04: map style C, dog's-eye hero, walk report, paw trail, the prices below.

## Idea in one line

A one-page dog-walking site for Cluj-Napoca built around a top-down watercolor map of the city with walk routes through public parks and along the Someș. Calm, warm and fast. Motion lives on the map; outside it only the paw trail changes color and in-page links scroll smoothly.

Style source: [Pawluxe](https://pawluxe-pets.framer.website/services/pet-grooming) colors and type, with its effects removed. Map idea: our own. [My Dog Company](https://www.mydogcompany.com/) was liked for its look and rejected for being slow; nothing heavy from it.

## Colors

| Token | Hex | Use |
|---|---|---|
| `--olive` | `#1B2F04` | headings, main buttons, map dots, dark price card |
| `--lime` | `#C1F585` | highlights, button text on olive, dot rings |
| `--orange` | `#FF8200` | WhatsApp booking buttons, walk routes, walking paw |
| `--cream` | `#FFF7F0` | page background |
| `--ink` | `#1F2937` | body text |
| `--muted` | `#5B6152` | secondary text |
| WhatsApp green | `#25D366` | floating WhatsApp button only |

Map, style C:

| Layer | Hex |
|---|---|
| land | `#FBF3E6` |
| parks | `#B9E58C` |
| forests | `#8CCB6A` |
| river, lakes | `#8FCBE6` |
| roads | `#FFFAF2` at 55% opacity |

Light theme only.

## Typography

Google Fonts with `display=swap`: **Bricolage Grotesque** (600, 800) for headings, the logo and big numbers; **DM Sans** (400, 500, 700) for everything else. Later: self-host as woff2, both families, Latin + Latin Extended subsets (Romanian ă â î ș ț).

| Role | Font | Size and style |
|---|---|---|
| Hero headline | Bricolage 800 | `clamp(46px, 7.4vw, 104px)`, -0.03em |
| Section heading | Bricolage 800 | `clamp(34px, 5vw, 60px)`, -0.02em |
| Card title | Bricolage 800 | 22px; park card name 30px |
| Price sub-heading | Bricolage 600 | 26px |
| Price figure | Bricolage 800 | 44px with "lei" at 18px; park card 38px |
| Body | DM Sans 400 | 16px, line-height 1.55 |
| Lead text | DM Sans 400, muted | hero 19px; report, visits and about 18px |
| Buttons, chips, tags | DM Sans 700 | buttons 16px, chips 14px, tags 13px |

Headings are olive (lime on olive blocks) with line-height 1.02. The dog pens page has its own heading sizes: H1 `clamp(38px, 6vw, 76px)`, section headings `clamp(30px, 4.4vw, 52px)`, olive box heading `clamp(26px, 3.6vw, 40px)`.

## Shapes

- Corner radius 22px (`--r`) on large blocks (map, hero image, cards, olive box), 10–18px on small ones (park card, hover card, photos), 28px on the phone frame, full pill on buttons, chips and tags.
- Borders: 1.5px olive on the language button and the chips, 2px olive on the legend paw, 8px olive around the phone frame. None on cards.
- Shadows only on things that float (floating WhatsApp button, hover card, park card) and a 1px one under the report's message bubble.

## Components

Class names are those in `src/page.html`; the dog pens page reuses that CSS and adds its own in `src/guide.html`.

- **Buttons** (`.btn`): pill, bold, 14px 22px, optional 20px icon. Olive with lime text; `.orange` (orange with white text) for booking on WhatsApp. No hover style.
- **Language button** (`.lang`): outline pill, 13px bold olive, shows the other language.
- **Focus**: every control gets a 3px orange outline, 3px off. A skip link to the map appears on focus (home page).
- **Nav**: logo (paw in a 34px lime circle + "Four Paws Cluj", Bricolage 800 22px) left; language button and "Programează pe WhatsApp" button right.
- **Chips** (`.chips button`): park buttons are white pills with olive text, olive with lime text when selected. Pen buttons are lime with a paw, olive with lime text when selected.
- **Tags**: small pills, 13px bold olive; cream in park cards, pale green (`#eaf9d9`) in the walk report.
- **Cards** (`.card`): white, radius 22px, padding 22px, no border or shadow, in a grid with 14px gaps. Used for prices, visit checklist, experience, booking rules, pen areas and questions. `.hi` is the highlighted price: olive, lime title and figure.
- **Checklist** (`.checks`): a ✓ in a 20px lime circle before each line.
- **Map marks**: park dot (lime ring, olive core, grows on hover, focus and selection) and dog pen paw (small lime circle). See Map.
- **Hover card** (`.tip`): 210px white, radius 16px: photo, name, length and price.
- **Park card** (`.panel`): white, radius 18px, close button in a 36px cream circle; side panel on wide screens, bottom sheet at 820px and below. Pen mode hides photos and price.
- **Walk report** (`.phone`): beige frame `#e9dfd3` with olive border, white message bubble with photo, pills, note, time and blue ticks.
- **Photos**: cover crop, rounded corners, a blurred preview behind until the photo loads. Pet photos are square with a bold olive caption.
- **Park list card** (`.pk`, dog pens page): 3:2 photo, name, tags, description, price and length, orange button.
- **Olive box** (`.cta`, dog pens page): heading in lime, pale text `#e9f3dc`, orange button.
- **Footer**: 44px round olive social buttons with lime icons, then one muted line with bold olive links.
- **Floating WhatsApp button**: 60px green circle, bottom right.

## Page, top to bottom

1. **Nav**: paw logo in a lime circle + name; RO/EN switch; "Programează pe WhatsApp" button (hidden on phones because the floating button covers it).
2. **Hero, dog's-eye view**: headline "Cluj, văzut de la *30 cm.*" with "30 cm." on a lime highlight. A short paragraph under it (what a walk is, its lengths, the starting price, a link to home visits), then the orange WhatsApp button showing the number. Right side: a photo taken at dog height (30 cm off the ground).
3. **Map, "Traseele noastre"**: see the Map section below.
4. **Walk report, "Raport după fiecare plimbare"** (no route map or distance: Dan has no GPS tracking): text on the left; on the right, a phone frame showing a sample WhatsApp message with a photo from the walk, dog name, park, time, pills "Pipi ✓ Caca ✓ Apă ✓", a short note, and blue ticks.
5. **Home visits, "Vizite la domiciliu"** (`#vizite`, added 2026-11-05 at Emilia's request): text on the left, orange "Vreau o vizită" button (WhatsApp: "Bună! Aș vrea o vizită la domiciliu pentru animalul meu."); on the right a white card "Ce fac la o vizită" with a checklist; below both, a row of 5 photos with captions (pisici, păsări, iepuri, hamsteri, reptile; 3 per row on phones). The hero line links to it.
6. **About, "Despre mine"** (`#despre`): Emilia's short bio (2 paragraphs, from her own text) + 4 experience cards (câini și pisici, păsări 16 ani, iepuri, reptile). Photos: `emilia-1..4.webp`, her real photos (one large, three small, all square) edited with gpt-image-2 on 2026-11-05 at Dan's request: clothes recolored olive with logos removed, backgrounds cream and green; face, pose and animals kept. Metadata stripped. Never an AI-made photo of her from nothing. Desktop: photos left, text and cards (2×2) right; phone: photos first.
7. **Prices**: two rows of cards, "Plimbări câini" and "Vizite la domiciliu", see Content. The "Plimbare lungă" card is olive with lime text (the one to look at first).
8. **Before you book, "Înainte să rezervi"** (`#rezervare`, added 2026-11-06, rules taken from other pet sitters' Instagram, only those not already on the site): 3 white cards: bookings confirmed by availability; free meet-and-greet before home visits (routine, temperament, special needs, keys); home visits paid in full at the meet-and-greet, no refund if the owner comes back early. Left out on purpose: last-minute/holiday fees (Dan: none), leash-only rule (Dan: not until there are some clients), boarding (not offered).
9. **Feedback, "Părerea ta"** (`#parerea-ta`, added 2026-12-27 at Emilia's request): one sentence and an olive "Lasă o recenzie pe Facebook" button to the review tab of the Four Paws Facebook page (`FB_REVIEW` in `tools/build.py`). No reviews, names or stars are shown, and no rating data for Google, until there are real ones.
10. **Footer**: Instagram and LinkedIn icons, then © year, name, "Cluj-Napoca", phone, a link to the dog pens page, "Date hartă © contribuitorii OpenStreetMap" (required by the map data license) and "Site făcut de Northdan Soft".
11. **Floating WhatsApp button**: bottom right, always visible.
12. **Paw trail**: small paws down the right edge of the page, every 70px, alternating left/right, turned 180° ±12° so the toes point down (the animal walks down the page as you scroll). Gray `#CFCFCF` by default; a paw turns black `#111` once it is above 60% of the screen height, and goes back to gray when you scroll up. 0.35s color change. Decoration only (`aria-hidden`).

## Dog pens page

`/tarcuri-caini-cluj/` (EN `/en/dog-parks-cluj/`), added 2026-11-12 to be found for "țarc câini Cluj" and "unde plimb câinele Cluj": breadcrumb, H1, one paragraph; the map still (routes drawn, no walking paw, no pulse), pen paws and park dots link down to their place in the list; pens grouped by neighborhood (white cards, Google Maps link, "poziție aproximativă" for the 3 from the Primăria list only); one card per park (photo 1, tags, description, price/length, WhatsApp button with the same message as the map card); 3 questions; olive WhatsApp box. Same nav, footer, colors and type as the home page. Only facts from `src/pens.json` and `src/spots.json`: no rules, opening hours or amenities nobody checked.

## Map

- **Drawing**: made from OpenStreetMap data (river Someșul Mic, named parks, forests, lakes, main and secondary roads), simplified to about 95 KB, cropped to the city (viewBox `100 30 880 490`). No map library, no map images from other servers, no API key. Built with `tools/map/` (see AGENTS.md). The watercolor layer is shown as a still image drawn from that SVG (`tools/map/bake.mjs`), because its filters were slow to repaint on phones; routes, dots and pens stay inline SVG on top.
- **Style C watercolor**: the fills (forests, parks, water, river) get an SVG filter: `feTurbulence` (fractal noise, base frequency 0.035, 3 octaves) → `feDisplacementMap` (scale 9) → slight blur blended back in. A paper grain layer (fine noise, multiply, 50%) sits over the whole map. Roads stay sharp. Parks and roads fade under the watercolor.
- **Routes**: one dotted orange loop per spot (2px dots, 9px gaps, 4px wide). Each loop follows the park shape; small parks get a larger loop so it reads at full map size.
- **Motion**:
  - When 35% of the map is on screen, all routes draw themselves in 2.6s (CSS `stroke-dashoffset` through a mask).
  - After that, an orange circle with a white paw walks each loop (SVG `animateMotion`, 12–26s per loop, each loop a different speed; 56s there and back along the Someș).
  - The park dots pulse softly all the time (2.4s).
  - With `prefers-reduced-motion`, routes are drawn at once, no walking paw, no pulse.
- **Dots**: olive center, lime ring, park name next to it with a land-colored halo. Hit area 34 units so fingers can tap it. Keyboard focusable; Enter or Space opens the card.
- **Hover** (mouse only, screens wider than 820px): small white card above the dot (below when there is no room) with a photo, name, length and price.
- **Click or tap**: park card. On a computer it slides in on the right inside the map; on a phone it rises from the bottom of the screen. It shows: name, 2–3 tags, 3 photos (one large, two small), one-line description, price + length, and an orange "Vreau plimbarea asta" button that opens WhatsApp with the message already filled in ("Bună! Aș vrea o plimbare în {park} ({length}).", English version when the page is in English). Closes with ×, Esc, or by opening another park. The page never moves by itself: no double-tap zoom on the map and the place buttons (iOS moves the page with it; pinch still zooms), and a finger sliding on the card does not scroll the page behind it.
- **Dog pens** (added 2026-11-05): 16 small lime circles with an olive paw (r 11), 13 from OpenStreetMap `leisure=dog_park` (named after the Primăria list where they match) + 3 from the Primăria list only (Cetățuia, Kovari Laszlo, Parcul Rozelor; position from the street or park, approximate), under the park dots and without names or routes. Tap or Enter opens the same card in "pen mode": name "Țarc câini · {street}", tags (neighborhood, țarc împrejmuit, fără lesă), one line, WhatsApp button; no photos, no price. A legend line under the park buttons explains them, with the link to the dog pens page on its own line below, regular weight; under it, one lime pill button per pen (paw + street, A–Z) opens the same card. Data: `src/pens.json` (lat/lon from OSM, street names from Nominatim); `dx`/`dy` there moves a paw that a park name covers.
- **Park buttons**: a row of pill buttons under the map, one per park, doing the same as the dots. Needed on phones, where the whole map is shown small.
- **Spots**, public places only, never a home address:

| Spot | Length | Price | Tags |
|---|---|---|---|
| Parcul Central | 30 min | 40 lei | lac, alei umbrite, câini mici și seniori |
| Parcul Babeș | 60 min | 60 lei | alei lungi, lângă Someș, câini energici |
| Parcul Feroviarilor | 30 min | 40 lei | aproape de centru, liniștit |
| Parcul Armătura | 30 min | 40 lei | Mărăști, alei largi |
| Iulius Parc | 30 min | 40 lei | lac, teren plat, mult spațiu |
| Parcul Aurel Vlaicu | 60 min | 60 lei | lacuri, Gheorgheni, tură lungă |
| Parcul Detunata | 30 min | 40 lei | Gheorgheni, liniștit, câini mici și seniori |
| Parcul Colina | 30 min | 40 lei | Mănăștur, umbră |
| Malul Someșului | 60 min | 60 lei | pe malul râului, dus-întors, câini energici |

  City only: Dan does not walk in Hoia or Făget forests (2026-11-04). "Malul Someșului" is an open path (there and back), so its walking paw goes out and back instead of looping. Park texts live in `src/spots.json`; `"label": "left"` or `"below"` moves the name where the default (right of the dot) would overlap or run off the map.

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

- Now: 28 AI dog photos (OpenAI gpt-image-2, Dan's call on 2026-11-04) of one golden-red English Cocker Spaniel with an olive-green harness and leash: `hero` (dog's-eye view) and `{park}-1…3` for each map spot. Files: `src/static/img/*.webp`; prompts and the generator: `tools/images/generate.py`.
- Home-visit photos `pet-{cat,bird,rabbit,hamster,reptile}.webp` (480 px, AI, 2026-11-05): indoors, hands only, no street view through windows. Replace with Emilia's real photos of her own animals under the same names.
- Same dog, same harness in every dog photo; people only as hands or legs, never faces; late spring, natural light.
- Replace them with real photos from Dan's walks as they come in, same file names: an AI photo read as a real client costs visitor trust if found out.
- Size: square, WebP, hero 900 px, park photos 720 px, each under 120 KB. On the home page, park photos load only when a park card or hover card opens (the walk report reuses `central-1`); the dog pens page shows each park's first photo. Photos below the hero load lazily, and each has a blurred preview (`tools/images/previews.py`).

## Speed and access

- Whole page under 300 KB before photos; no JavaScript framework; one small inline script, plus the GoatCounter visit counter (no cookies).
- No horizontal scroll at 400px width; 20px side padding.
- Text contrast at least 4.5:1 (olive on cream and lime on olive both pass).
- Every control reachable by keyboard; the map has an `aria-label`, and each dot has a role and a name.
