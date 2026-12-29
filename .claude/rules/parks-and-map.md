---
paths:
  - "src/spots.json"
  - "src/pens.json"
  - "src/parks.html"
  - "src/pens.html"
  - "src/map-base.*"
  - "src/static/img/paint/**"
  - "tools/map/**"
---

# Parks, dog pens and the map

## Which parks are on the site

- A park goes on the parks page when it is public, has a name, is open today by OpenStreetMap plus a second source where there is one (city hall, local press), and has about 0.3 hectares or more, so a 30-minute walk fits in or around it.
- Dogs on a leash may go into any park in Cluj (Dan, 2026-12-28): a missing source about dogs keeps no park out, and the site never says that a sign forbids them.
- Every line about a park comes from a source; no data from Google Maps, and no photo on the parks page until there are real ones.
- Left out on 2026-12-28:
  - Hoia and Făget (city parks only);
  - Grădina Botanică and Parcul Etnografic (ticket);
  - Baza Sportivă Gheorgheni and "La Terenuri" (their own rules forbid pets);
  - Parcul Est, Parcul Bună Ziua and the park on Canalul Morii by Parcul Rozelor (not built or not open yet);
  - Calvaria hill and the USAMV campus (private or university grounds);
  - the small park by Baza Sportivă Unirea (land given to a private owner in court).

## Data files

- `src/spots.json`: all parks: name (`short` on the map), neighborhood (`area`), price, RO/EN length, tags, description, `in` when the WhatsApp message needs other words than "în <name>".
  - `home` says where the name stands on the phone, tablet and wide map of the home page. Only the main parks have `home`; those have a walk drawn, and their keys must match the routes in `tools/map/map.json` (the build stops if they differ). The others have `lat`, `lon` and `osm`.
  - On the parks page the build places the names itself (`name_sides`), without "Parcul", and leaves out those that do not fit.
  - `edge`: the park is beyond the edge of that view's map, so an arrow stands there.
- `src/pens.json`: the 16 city dog pens shown as small paws on the map (OSM `leisure=dog_park` + the Primăria list). Optional `"notes": {"ro": …, "en": …}` per pen (fence, water, benches, shade, how busy, from Emilia's visits) shows under the pen on the dog pens page.

## Map layers

The painted map is a still image (`src/static/img/paint/map-<width>.{avif,webp}`), drawn once from `src/map-base.svg` by `node tools/map/bake.mjs` (needs Chrome, playwright-core from a project named in `PLAYWRIGHT_DIR`, cwebp, avifenc), together with the paint edges and the pigment of the colored fields. Walks are an SVG on top, parks and pens are HTML buttons. After changing `src/map-base.svg` or `tools/map/map.json`, run `bake.mjs`; the build stops if the images are out of date.

## Changing the map area or the main parks

`tools/map/map.json` is committed, so the build never needs the internet.

```bash
tools/map/fetch.sh                                            # OpenStreetMap layers → tools/map/osm/ (gitignored)
python3 -I tools/map/gen.py tools/map/osm tools/map/map.json      # simplify into SVG paths + walk routes
node tools/map/bake.mjs                                            # draw the map images again
```

- `fetch.sh`: the Overpass server often answers "at capacity"; the script retries small queries, so give it a few minutes.
- `gen.py` holds the map area (`LON0…LAT1`) and the walk spots (`spots`). To add a main park: add it there with its exact OSM name, regenerate, then give the same key a `home` in `src/spots.json`. A park for the parks page alone needs only `src/spots.json`.
