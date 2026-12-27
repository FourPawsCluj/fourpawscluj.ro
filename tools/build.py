"""Builds the site into _site/ (what GitHub Pages publishes).

    python3 -I tools/build.py

Inputs: src/page.html (one template for both languages), src/guide.html (the dog pens and parks page,
which reuses page.html's CSS and icons), src/spots.json (map parks), src/pens.json (dog pens),
tools/map/map.json (map shapes from tools/map/gen.py), src/static/ (icons, robots, CNAME…).
Text in the template is written {{Romanian||English}}; @@NAME@@ marks values filled in here.
"""
import math, datetime, hashlib, html, json, os, re, shutil, sys, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '_site')
SITE = 'https://fourpawscluj.ro'
PHONE = '40746048445'
VIEWBOX = (100, 30, 880, 490)  # x, y, w, h: the city, without the forests
PAW = ('M12 13.5c-2.6 0-5.5 2.6-5.5 5 0 1.6 1.3 2.5 2.8 2.5 1.2 0 1.8-.6 2.7-.6s1.5.6 2.7.6c1.5 0 2.8-.9 2.8-2.5 '
       '0-2.4-2.9-5-5.5-5ZM6.2 12.3c1.3-.4 1.9-2 1.4-3.5-.5-1.6-1.9-2.5-3.2-2.1-1.3.4-1.9 2-1.4 3.5.5 1.6 1.9 2.5 '
       '3.2 2.1Zm11.6 0c1.3.4 2.7-.5 3.2-2.1.5-1.5-.1-3.1-1.4-3.5-1.3-.4-2.7.5-3.2 2.1-.5 1.5.1 3.1 1.4 3.5ZM9.4 '
       '8.4c1.4 0 2.4-1.5 2.4-3.3S10.8 2 9.4 2 7 3.4 7 5.1s1 3.3 2.4 3.3Zm5.2 0c1.4 0 2.4-1.5 2.4-3.3S16 2 14.6 '
       '2s-2.4 1.4-2.4 3.1 1 3.3 2.4 3.3Z')
SOCIAL = [  # (name, url): shown as icons in the footer and as sameAs in the structured data
    ('Instagram', 'https://www.instagram.com/fourpawscluj/'),
    ('LinkedIn', 'https://www.linkedin.com/in/fourpawscluj'),
]
ICONS = {
    'Instagram': '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/>'
                 '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.3" fill="currentColor"/>',
    'Facebook': '<path fill="currentColor" d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.4V14h2.8v8z"/>',
    'LinkedIn': '<path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zm7 0h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.2c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7V21h-4z"/>',
}


def social_links():
    return ''.join(f'<a class="soc" href="{u}" rel="noopener me" target="_blank" aria-label="{n}">'
                   f'<svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[n]}</svg></a>' for n, u in SOCIAL)


# where a person writes a recommendation on the Four Paws Facebook page (the page has no short name yet)
FB_REVIEW = 'https://www.facebook.com/profile.php?id=61595916155746&sk=reviews'

GOATCOUNTER = 'fourpawscluj'  # account name at goatcounter.com (Dan makes it); empty = no counting at all


def add_counter(page, where):
    """GoatCounter (no cookies): page views, plus clicks on WhatsApp and phone links named by the page they are on."""
    if not GOATCOUNTER:
        return page
    page = re.sub(r'<a ((?:class="[^"]*" )?(?:id="[^"]*" )?href="(https://wa\.me/|tel:))',
                  lambda x: f'<a data-goatcounter-click="{"whatsapp" if "wa.me" in x.group(2) else "telefon"}{where}" ' + x.group(1), page)
    tag = f'<script data-goatcounter="https://{GOATCOUNTER}.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>'
    return page.replace('</body>', tag + '\n</body>', 1)


PRICES = [  # (ro name, en name, lei, minutes) — keep in step with the price cards in page.html
    ('Prima plimbare', 'Trial walk', 30, 30), ('Plimbare scurtă', 'Short walk', 40, 30),
    ('Plimbare lungă', 'Long walk', 60, 60), ('Tura mare', 'Big walk', 80, 90),
    ('Pachet 10 plimbări', '10-walk pack', 350, 300),
    ('Vizită scurtă', 'Short visit', 40, 30), ('Vizită de o oră', 'One-hour visit', 60, 60),
    ('2 vizite pe zi', '2 visits a day', 100, 120), ('Oră în plus', 'Extra hour', 20, 60),
]


def read(*p):
    with open(os.path.join(ROOT, *p), encoding='utf-8') as f:
        return f.read()


def wa(text):
    return f'https://wa.me/{PHONE}?text=' + urllib.parse.quote(text)


def pick(src, lang):
    i = 0 if lang == 'ro' else 1
    return re.sub(r'\{\{(.*?)\|\|(.*?)\}\}', lambda m: m.group(i + 1), src, flags=re.S)


LABEL = {  # where a spot's name sits; set "label" in src/spots.json when the default overlaps something
    None: '<text x="22" y="6">{name}</text></g>',
    'left': '<text x="-22" y="6" text-anchor="end">{name}</text></g>',
    'below': '<text x="0" y="40" text-anchor="middle">{name}</text></g>',
}


LON0, LON1, LAT0, LAT1 = 23.505, 23.665, 46.700, 46.800  # same map area as tools/map/gen.py


def project(lat, lon, m):
    return (lon - LON0) / (LON1 - LON0) * m['w'], (LAT1 - lat) / (LAT1 - LAT0) * m['h']


def pen_marks(m, pens, lang):
    """Dog pens (OSM leisure=dog_park): small lime paws under the park dots, nudged off a park dot they would cover."""
    dots = [r['c'] for r in m['routes'].values()]
    out = []
    for k, p in pens.items():
        x, y = project(p['lat'], p['lon'], m)
        x, y = x + p.get('dx', 0), y + p.get('dy', 0)  # set dx/dy in src/pens.json when a park name covers the paw
        for cx, cy in dots:
            d = math.hypot(x - cx, y - cy)
            if d < 32:
                ux, uy = ((x - cx) / d, (y - cy) / d) if d > 1 else (-.6, .8)
                x, y = cx + ux * 32, cy + uy * 32
        name = html.escape(p['name'])
        out.append(f'<g class="pen" data-p="{k}" tabindex="0" role="button" aria-label="{"Țarc câini" if lang == "ro" else "Dog pen"}: {name}" '
                   f'transform="translate({x:.1f} {y:.1f})"><circle class="hit" r="22"/><circle class="pring" r="11"/>'
                   f'<use href="#paw" x="-7" y="-7" width="14" height="14"/></g>')
    chips = ''.join(f'<button type="button" data-p="{k}"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#paw"/></svg>'
                    f'{html.escape(p["name"])}</button>' for k, p in sorted(pens.items(), key=lambda kv: kv[1]['name']))
    return '\n'.join(out), chips


def map_parts(m, spots):
    defs, routes, marks, chips = [], [], [], []
    for i, (k, r) in enumerate(m['routes'].items()):
        name = html.escape(spots[k]['name'])
        defs.append(f'<path id="r-{k}" d="{r["d"]}"/>'
                    f'<mask id="m-{k}" maskUnits="userSpaceOnUse" x="-200" y="-200" width="1400" height="1400">'
                    f'<path class="route-mask" pathLength="1" d="{r["d"]}"/></mask>')
        routes.append(f'<path class="route-base" mask="url(#m-{k})" d="{r["d"]}"/>'
                      f'<g class="walker" aria-hidden="true"><circle r="10"/><path transform="translate(-6 -6) scale(.5)" d="{PAW}"/>'
                      f'<animateMotion begin="indefinite" dur="{(12 + i * 2) * (2 if r.get("open") else 1)}s" repeatCount="indefinite"'
                      f'{" keyPoints=\"0;1;0\" keyTimes=\"0;.5;1\" calcMode=\"linear\"" if r.get("open") else ""}><mpath href="#r-{k}"/></animateMotion></g>')
        x, y = r['c']
        marks.append(f'<g class="spot" data-k="{k}" tabindex="0" role="button" aria-label="{name}" transform="translate({x} {y})">'
                     f'<circle class="hit" r="34"/><circle class="pulse" r="16"/><circle class="ring" r="14"/><circle class="core" r="5"/>'
                     + LABEL.get(spots[k].get('label'), LABEL[None]).format(name=name))
        chips.append(f'<button type="button" data-k="{k}">{name}</button>')
    return ''.join(defs), '\n'.join(routes), '\n'.join(marks), ''.join(chips)


def jsonld(lang, url):
    return json.dumps({
        '@context': 'https://schema.org', '@type': 'LocalBusiness', '@id': SITE + '/#business',
        'name': 'Four Paws Cluj', 'url': url, 'image': SITE + '/og-image.png',
        'telephone': '+' + PHONE, 'priceRange': '20–350 RON',
        'description': 'Dog walker și pet sitter în Cluj-Napoca: plimbări pentru câini și vizite la domiciliu pentru animale.' if lang == 'ro' else 'Dog walker and pet sitter in Cluj-Napoca: dog walks and pet home visits.',
        'areaServed': [{'@type': 'City', 'name': 'Cluj-Napoca'}, {'@type': 'City', 'name': 'Florești'}],
        'sameAs': [u for _, u in SOCIAL],
        'makesOffer': [{'@type': 'Offer', 'name': ro if lang == 'ro' else en, 'price': lei, 'priceCurrency': 'RON'}
                       for ro, en, lei, _ in PRICES],
    }, ensure_ascii=False)


GUIDE = {'ro': 'tarcuri-caini-cluj/', 'en': 'en/dog-parks-cluj/'}  # the dog pens and parks page
AREA_EN = {'Centru': 'Centre'}


def maps_link(p):
    return f'https://www.google.com/maps/search/?api=1&query={p["lat"]},{p["lon"]}'


def guide_parts(m, spots, pens, lang):
    """Map (still: routes, park dots, pen paws that link to the list), pens grouped by area, park cards."""
    routes = ''.join(f'<path class="route-base" d="{r["d"]}"/>' for r in m['routes'].values())
    pens_svg, _ = pen_marks(m, pens, lang)
    pens_svg = re.sub(r'<g class="pen" data-p="([\w-]+)" tabindex="0" role="button" (aria-label="[^"]*") (transform="[^"]*")>(.*?)</g>',
                      r'<a class="pen" href="#\1" \2><g \3>\4</g></a>', pens_svg)
    marks = []
    for k, r in m['routes'].items():
        x, y = r['c']
        name = html.escape(spots[k]['name'])
        marks.append(f'<a class="spot" href="#parc-{k}" aria-label="{name}"><g transform="translate({x} {y})">'
                     f'<circle class="hit" r="34"/><circle class="ring" r="14"/><circle class="core" r="5"/>'
                     + LABEL.get(spots[k].get('label'), LABEL[None]).format(name=name) + '</a>')
    by_area = {}
    for k, p in pens.items():
        by_area.setdefault(p['area'], []).append((k, p))
    approx = 'poziție aproximativă' if lang == 'ro' else 'approximate position'
    nav = 'Deschide în Google Maps' if lang == 'ro' else 'Open in Google Maps'
    areas = ''.join(
        f'<div class="card"><h3>{html.escape(a if lang == "ro" else AREA_EN.get(a, a))}</h3><ul>'
        + ''.join(f'<li id="{k}"><b>{html.escape(p["name"])}</b><a href="{maps_link(p)}" target="_blank" rel="noopener">{nav} →</a>'
                  + (f'<small>{approx}</small>' if 'osm' not in p else '')
                  + (f'<span class="note">{html.escape(p["notes"][lang])}</span>' if p.get('notes') else '') + '</li>'
                  for k, p in sorted(ps, key=lambda kp: kp[1]['name']))
        + '</ul></div>' for a, ps in sorted(by_area.items()))
    parks = []
    for k, s in spots.items():
        t = s[lang]
        hi = (f'Bună! Aș vrea o plimbare în {s["name"]} ({t["dur"]}).' if lang == 'ro'
              else f"Hi! I'd like a walk in {s['name']} ({t['dur']}).")
        parks.append(f'<article class="pk" id="parc-{k}"><img src="/img/{k}-1.webp" width="720" height="720" loading="lazy" alt="{html.escape(s["name"])}">'
                     f'<div><h3>{html.escape(s["name"])}</h3><div class="tags">{"".join(f"<span>{html.escape(x)}</span>" for x in t["tags"])}</div>'
                     f'<p>{html.escape(t["desc"])}</p><p class="meta"><b>{s["price"]} lei</b> / {t["dur"]}</p>'
                     f'<a class="btn orange" href="{html.escape(wa(hi))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><use href="#wa"/></svg>'
                     f'{"Vreau o plimbare aici" if lang == "ro" else "Book a walk here"}</a></div></article>')
    return routes, pens_svg, '\n'.join(marks), areas, ''.join(parks)


def guide_jsonld(lang, url, home):
    return json.dumps({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Four Paws Cluj', 'item': home},
        {'@type': 'ListItem', 'position': 2, 'name': 'Țarcuri și parcuri pentru câini' if lang == 'ro' else 'Dog pens and parks', 'item': url},
    ]}, ensure_ascii=False)


def add_previews(page, previews):
    """Each <img src="/img/X.webp"> gets X's tiny preview as its background, seen until the photo arrives."""
    def one(x):
        name = x.group(1)
        if name not in previews:
            sys.exit(f'no preview for /img/{name}.webp: run python3 -I tools/images/previews.py')
        return f'{x.group(0)} style="background:url({previews[name]}) center/cover"'
    return re.sub(r'<img\b[^>]*?\ssrc="/img/([\w-]+)\.webp"', one, page)


MAP_WIDTHS = (800, 1400, 2280)  # widths of src/static/img/map-<w>.webp, drawn by tools/map/bake.mjs


def map_base(m):
    """The watercolor map as one standalone SVG (src/map-base.svg filled in); bake.mjs turns it into images."""
    vals = {'VIEWBOX': ' '.join(map(str, VIEWBOX)), **{'L_' + k: v for k, v in m['layers'].items()}}
    return re.sub(r'@@(\w+)@@', lambda x: vals[x.group(1)], read('src', 'map-base.svg'))


def check_map_images(m):
    want = hashlib.sha256(map_base(m).encode()).hexdigest()
    have = read('src', 'map-base.sha256').strip() if os.path.exists(os.path.join(ROOT, 'src', 'map-base.sha256')) else ''
    imgs = all(os.path.exists(os.path.join(ROOT, 'src', 'static', 'img', f'map-{w}.webp')) for w in MAP_WIDTHS)
    imgs = imgs and os.path.exists(os.path.join(ROOT, 'src', 'static', 'img', 'map-grain.webp'))
    if want != have or not imgs:
        sys.exit('the map images are older than src/map-base.svg or tools/map/map.json: run node tools/map/bake.mjs')


def build():
    m = json.loads(read('tools', 'map', 'map.json'))
    spots = json.loads(read('src', 'spots.json'))
    pens = json.loads(read('src', 'pens.json'))
    previews = json.loads(read('src', 'previews.json'))
    missing = sorted({f'{k}-{i}' for k in spots for i in (1, 2, 3)} - set(previews))
    if missing:
        sys.exit(f'no preview for {missing}: run python3 -I tools/images/previews.py')
    if set(spots) != set(m['routes']):
        sys.exit(f'spots.json {sorted(spots)} and map.json routes {sorted(m["routes"])} differ')
    check_map_images(m)
    defs, routes, marks, chips = map_parts(m, spots)
    tpl = read('src', 'page.html')
    gtpl = read('src', 'guide.html')
    css = re.search(r'<style>\n(.*?)</style>', tpl, re.S).group(1)
    symbols = re.search(r'<svg width="0" height="0".*?</svg>', tpl, re.S).group(0)
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, 'src', 'static'), OUT)
    for lang, path in (('ro', ''), ('en', 'en/')):
        url = f'{SITE}/{path}'
        hello = 'Bună ziua! Aș vrea o întâlnire pentru a discuta despre animalul meu.' if lang == 'ro' else "Hello! I'd like to meet to talk about my pet."
        pens_svg, pen_chips = pen_marks(m, pens, lang)
        vals = {
            'URL': url, 'SITE': SITE, 'ROOT': '/', 'HOME': '/' + path,
            'OTHER': '/en/' if lang == 'ro' else '/', 'WA': html.escape(wa(hello)),
            'WAVISIT': html.escape(wa('Bună! Aș vrea o vizită la domiciliu pentru animalul meu.' if lang == 'ro'
                                      else "Hi! I'd like a home visit for my pet.")),
            'FBREVIEW': html.escape(FB_REVIEW), 'FBICON': ICONS['Facebook'],
            'VIEWBOX': ' '.join(map(str, VIEWBOX)), 'ROUTEDEFS': defs, 'ROUTES': routes,
            'SPOTS': marks, 'PENS': pens_svg, 'PENCHIPS': pen_chips, 'PENSJSON': json.dumps(pens, ensure_ascii=False), 'CHIPS': chips, 'PAW': PAW, 'SOCIALLINKS': social_links(),
            'SPOTSJSON': json.dumps(spots, ensure_ascii=False),
            'PREVIEWSJSON': json.dumps({k: v for k, v in previews.items() if k.rsplit('-', 1)[0] in spots}), 'JSONLD': jsonld(lang, url),
            'MAPSRCSET': ', '.join(f'/img/map-{w}.webp {w}w' for w in MAP_WIDTHS),
            'YEAR': str(datetime.date.today().year), 'GUIDE': '/' + GUIDE[lang],
        }
        page = pick(tpl, lang)
        page = re.sub(r'@@(\w+)@@', lambda x: vals[x.group(1)], page)
        page = add_previews(page, previews)
        page = add_counter(page, '/' + path)
        os.makedirs(os.path.join(OUT, path), exist_ok=True)
        with open(os.path.join(OUT, path, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(page)
        print(f'{path or "/"}index.html  {len(page.encode()) // 1024} KB')
        gpath = GUIDE[lang]
        g_routes, g_pens, g_spots, areas, parks = guide_parts(m, spots, pens, lang)
        gvals = {**vals, 'URL': f'{SITE}/{gpath}', 'OTHER': '/' + GUIDE['en' if lang == 'ro' else 'ro'],
                 'JSONLD': guide_jsonld(lang, f'{SITE}/{gpath}', url), 'CSS': pick(css, lang),
                 'SYMBOLS': re.sub(r'@@PAW@@', PAW, symbols), 'ROUTES': g_routes, 'PENS': g_pens, 'SPOTS': g_spots,
                 'AREAS': areas, 'PARKS': parks, 'NPENS': str(len(pens)), 'NPARKS': str(len(spots))}
        gpage = re.sub(r'@@(\w+)@@', lambda x: gvals[x.group(1)], pick(gtpl, lang))
        gpage = add_previews(gpage, previews)
        gpage = add_counter(gpage, '/' + gpath)
        os.makedirs(os.path.join(OUT, gpath), exist_ok=True)
        with open(os.path.join(OUT, gpath, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(gpage)
        print(f'{gpath}index.html  {len(gpage.encode()) // 1024} KB')
    today = datetime.date.today().isoformat()
    urls = ''
    for pair in (('', 'en/'), (GUIDE['ro'], GUIDE['en'])):
        alt = ''.join(f'<xhtml:link rel="alternate" hreflang="{h}" href="{SITE}/{p}"/>' for h, p in zip(('ro', 'en'), pair))
        urls += ''.join(f'<url><loc>{SITE}/{p}</loc><lastmod>{today}</lastmod>{alt}</url>' for p in pair)
    with open(os.path.join(OUT, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                f'xmlns:xhtml="http://www.w3.org/1999/xhtml">{urls}</urlset>\n')


if __name__ == '__main__':
    if sys.argv[1:] == ['--map-base']:  # used by tools/map/bake.mjs
        sys.stdout.write(map_base(json.loads(read('tools', 'map', 'map.json'))))
    else:
        build()
