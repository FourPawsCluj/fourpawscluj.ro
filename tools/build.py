"""Builds the site into _site/ (what GitHub Pages publishes).

    python3 -I tools/build.py

Inputs: src/page.html (one template for both languages), src/guide.html (the dog pens and parks page,
which reuses page.html's fonts, CSS and icons), src/spots.json (map parks), src/pens.json (dog pens),
tools/map/map.json (map shapes from tools/map/gen.py), src/static/ (icons, robots, CNAME…).
Text in the template is written {{Romanian||English}}; @@NAME@@ marks values filled in here.
"""
import math, datetime, hashlib, html, json, os, re, shutil, sys, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '_site')
SITE = 'https://fourpawscluj.ro'
PHONE = '40746048445'
VIEWBOX = (0, 20, 1000, 580)  # x, y, w, h in map units: the painted part of the city (page.html's .plane shows it; its CSS uses the same numbers)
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


LON0, LON1, LAT0, LAT1 = 23.505, 23.665, 46.700, 46.800  # same map area as tools/map/gen.py


def project(lat, lon, m):
    return (lon - LON0) / (LON1 - LON0) * m['w'], (LAT1 - lat) / (LAT1 - LAT0) * m['h']


# The map is one picture shown two ways: as it is on a wide screen, and turned a quarter on a phone (west at the top, the
# Someș runs down the screen). A mark carries its place in map units and page.html's CSS turns it into pixels for both.
VIEWS = {'phone': .86, 'tablet': 1.07, 'wide': 1.6}  # pixels per map unit on a 390, 768 and 1440 px wide screen: only used to keep names and paws apart


def label_box(x, y, side, name, wide):
    """The rectangle (in px, y down) of a park's name around its dot; `side` is "phone"/"tablet"/"wide" in src/spots.json."""
    w = len(name) * (8.8 if wide else 7.7)
    left, top = {'r': (x + 14, y - 16), 'u': (x + 14, y - 34), 'l': (x - 14 - w, y - 16), 'b': (x - w / 2, y + 12), 't': (x - w / 2, y - 48), 'e': (x + 16 - w, y + 12)}[side]
    return left - 15, top - 12, left + w + 15, top + 48


def pen_places(m, spots, pens):
    """Each pen's place in map units, once per view, moved as little as it takes for a finger to hit it alone: off the park
    names, 34 px from a park dot and 32 px from the next pen."""
    out = {}
    for view, px in VIEWS.items():
        def turn(x, y):
            return [-y * px, x * px] if view == 'phone' else [x * px, y * px]
        at = {k: turn(*project(p['lat'], p['lon'], m)) for k, p in pens.items()}
        dots = {k: turn(*r['c']) for k, r in m['routes'].items()}
        boxes = [label_box(*dots[k], spots[k][view], spots[k]['name'], view == 'wide') for k in dots]
        for _ in range(200):
            moved = False
            for k, a in at.items():
                for left, top, right, bottom in boxes:
                    if left < a[0] < right and top < a[1] < bottom:
                        a[:] = min(((a[0] - left, [left, a[1]]), (right - a[0], [right, a[1]]), (a[1] - top, [a[0], top]), (bottom - a[1], [a[0], bottom])))[1]
                        moved = True
                for other, gap in [(d, 34) for d in dots.values()] + [(b, 32) for o, b in at.items() if o != k]:
                    dx, dy = a[0] - other[0], a[1] - other[1]
                    d = math.hypot(dx, dy)
                    if d < gap - .5:
                        ux, uy = (dx / d, dy / d) if d > 1 else (-.6, .8)
                        a[0], a[1], moved = other[0] + ux * gap, other[1] + uy * gap, True
            if not moved:
                break
        else:
            sys.exit(f'the dog pens do not find room on the {view} map: change "{view}" of a park in src/spots.json')
        for k, (x, y) in at.items():
            out[k, view] = (y / px, -x / px) if view == 'phone' else (x / px, y / px)
    return out


def map_marks(m, spots, pens, lang, guide=False):
    """The park dots with their names and the dog pens' paws, as buttons over the map (links into the lists on the pens page)."""
    places, out = pen_places(m, spots, pens), []
    for k, p in pens.items():
        (x, y), (tx, ty), (wx, wy) = (places[k, v] for v in VIEWS)
        what = f'class="pen" style="--x:{x:.1f};--y:{y:.1f};--tx:{tx:.1f};--ty:{ty:.1f};--wx:{wx:.1f};--wy:{wy:.1f}" aria-label="{"Țarc câini" if lang == "ro" else "Dog pen"}: {html.escape(p["name"])}"'
        icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#paw"/></svg>'
        out.append(f'<a href="#{k}" {what}>{icon}</a>' if guide else f'<button type="button" data-p="{k}" {what}>{icon}</button>')
    for k, r in m['routes'].items():
        s, (x, y) = spots[k], r['c']
        what = f'class="spot p-{s["phone"]} t-{s["tablet"]} w-{s["wide"]}" style="--x:{x};--y:{y}"'
        text = f'<i></i><span><b>{html.escape(s["name"])}</b> <small>{s[lang]["dur"]}, {s["price"]} lei</small></span>'
        out.append(f'<a href="#parc-{k}" {what}>{text}</a>' if guide else f'<button type="button" data-k="{k}" {what}>{text}</button>')
    return '\n'.join(out)


def map_routes(m, walk):
    """The dotted walks; with `walk`, each draws itself and a paw then walks it (see the script in page.html)."""
    if not walk:
        return ''.join(f'<path class="route" d="{r["d"]}"/>' for r in m['routes'].values())
    out = []
    for i, (k, r) in enumerate(m['routes'].items()):
        out.append(f'<mask id="m-{k}" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="620"><path class="route-mask" pathLength="1" d="{r["d"]}"/></mask>'
                   f'<path class="route" id="r-{k}" data-k="{k}" mask="url(#m-{k})" d="{r["d"]}"/>'
                   f'<g class="walker"><g><circle r="8"/><path transform="translate(-5 -5) scale(.42)" d="{PAW}"/></g>'
                   f'<animateMotion begin="indefinite" dur="{(12 + i * 2) * (2 if r.get("open") else 1)}s" repeatCount="indefinite"'
                   f'{" keyPoints=\"0;1;0\" keyTimes=\"0;.5;1\" calcMode=\"linear\"" if r.get("open") else ""}><mpath href="#r-{k}"/></animateMotion></g>')
    return ''.join(out)


def pen_links(pens, lang):
    return ''.join(f'<li><a href="/{GUIDE[lang]}#{k}">{html.escape(p["name"])}</a></li>' for k, p in sorted(pens.items(), key=lambda kv: kv[1]['name']))


def line(*minutes, more=False):
    """The line under a price: as long as the time (1.9 px a minute), drawn a little by hand like the walks on the map."""
    x, out = 3, ''
    for mins in minutes:
        w = mins * 1.9 - 8
        n = max(2, round(w / 22))
        d = f'M{x:.0f} 7'
        for i in range(1, n + 1):
            px, py = x + w * i / n, 7 + 1.5 * math.sin(i * 2.1 + mins)
            d += f'S{px - w / n / 2:.1f} {py + (1.2 if i % 2 else -1):.1f} {px:.1f} {py:.1f}'
        out, x = out + d, x + w + 14
    return f'<svg class="ln{" more" if more else ""}" width="{x:.0f}" height="14" viewBox="0 0 {x:.0f} 14" aria-hidden="true"><path d="{out}"/></svg>'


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


def guide_parts(spots, pens, lang):
    """The pens grouped by area and the parks, as lists."""
    by_area = {}
    for k, p in pens.items():
        by_area.setdefault(p['area'], []).append((k, p))
    approx = 'poziție aproximativă' if lang == 'ro' else 'approximate position'
    nav = 'Deschide în Google Maps' if lang == 'ro' else 'Open in Google Maps'
    areas = ''.join(
        f'<div class="area"><h3>{html.escape(a if lang == "ro" else AREA_EN.get(a, a))}</h3><ul>'
        + ''.join(f'<li id="{k}"><b>{html.escape(p["name"])}</b><a href="{maps_link(p)}" target="_blank" rel="noopener">{nav}</a>'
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
                     f'<div><h3>{html.escape(s["name"])}</h3><p class="tags">{", ".join(html.escape(x) for x in t["tags"])}</p>'
                     f'<p>{html.escape(t["desc"])}</p><p class="meta"><b>{s["price"]} lei</b> / {t["dur"]}</p>'
                     f'<a class="btn dark" href="{html.escape(wa(hi))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#wa"/></svg>'
                     f'{"Vreau o plimbare aici" if lang == "ro" else "Book a walk here"}</a></div></article>')
    return areas, ''.join(parks)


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


MAP_WIDTHS = (1200, 1800, 2600)  # widths of src/static/img/paint/map-<w>.{avif,webp}, drawn by tools/map/bake.mjs


def map_base(m):
    """The painted map as one standalone SVG (src/map-base.svg filled in); bake.mjs turns it into images."""
    vals = {'VIEWBOX': ' '.join(map(str, VIEWBOX)), **{'L_' + k: v for k, v in m['layers'].items()}}
    return re.sub(r'@@(\w+)@@', lambda x: vals[x.group(1)], read('src', 'map-base.svg'))


def pictures(page):
    """<x-pic src="cut/dog" widths="480 728" sizes="…" width= height= alt=…> becomes a <picture>: AVIF, WebP for older phones."""
    def one(x):
        attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', x.group(1)))
        src, widths, sizes = attrs.pop('src'), attrs.pop('widths').split(), attrs.pop('sizes')
        for w in widths:
            for ext in ('avif', 'webp'):
                if not os.path.exists(os.path.join(ROOT, 'src', 'static', 'img', f'{src}-{w}.{ext}')):
                    sys.exit(f'no /img/{src}-{w}.{ext}: run tools/images/cutouts.sh or node tools/map/bake.mjs')
        srcset = {e: ', '.join(f'/img/{src}-{w}.{e} {w}w' for w in widths) for e in ('avif', 'webp')}
        rest = ' '.join(f'{k}="{v}"' for k, v in attrs.items())
        return (f'<picture><source type="image/avif" srcset="{srcset["avif"]}" sizes="{sizes}">'
                f'<img src="/img/{src}-{widths[0]}.webp" srcset="{srcset["webp"]}" sizes="{sizes}" {rest}></picture>')
    return re.sub(r'<x-pic ([^>]*)>', one, page)


def check_map_images(m):
    want = hashlib.sha256(map_base(m).encode()).hexdigest()
    have = read('src', 'map-base.sha256').strip() if os.path.exists(os.path.join(ROOT, 'src', 'map-base.sha256')) else ''
    imgs = all(os.path.exists(os.path.join(ROOT, 'src', 'static', 'img', 'paint', f'map-{w}.{x}')) for w in MAP_WIDTHS for x in ('avif', 'webp'))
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
    tpl = read('src', 'page.html')
    gtpl = read('src', 'guide.html')
    css = re.search(r'<style>\n(:root.*?)</style>', tpl, re.S).group(1)
    bar = re.search(r'<!-- bar -->\n(.*?)<!-- /bar -->', tpl, re.S).group(1)
    fonts = re.search(r'<!-- fonts -->.*?<!-- /fonts -->', tpl, re.S).group(0)
    symbols = re.search(r'<svg width="0" height="0".*?</svg>', tpl, re.S).group(0)
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, 'src', 'static'), OUT)
    for lang, path in (('ro', ''), ('en', 'en/')):
        url = f'{SITE}/{path}'
        hello = 'Bună ziua! Aș vrea o întâlnire pentru a discuta despre animalul meu.' if lang == 'ro' else "Hello! I'd like to meet to talk about my pet."
        vals = {
            'URL': url, 'SITE': SITE, 'ROOT': '/', 'HOME': '/' + path,
            'OTHER': '/en/' if lang == 'ro' else '/', 'WA': html.escape(wa(hello)),
            'WAVISIT': html.escape(wa('Bună! Aș vrea o vizită la domiciliu pentru animalul meu.' if lang == 'ro'
                                      else "Hi! I'd like a home visit for my pet.")),
            'FBREVIEW': html.escape(FB_REVIEW), 'FBICON': ICONS['Facebook'],
            'VIEWBOX': ' '.join(map(str, VIEWBOX)), 'ROUTES': map_routes(m, True), 'MARKS': map_marks(m, spots, pens, lang),
            'PENLINKS': pen_links(pens, lang), 'PENSJSON': json.dumps(pens, ensure_ascii=False), 'PAW': PAW, 'SOCIALLINKS': social_links(),
            'SPOTSJSON': json.dumps(spots, ensure_ascii=False),
            'PREVIEWSJSON': json.dumps({k: v for k, v in previews.items() if k.rsplit('-', 1)[0] in spots}), 'JSONLD': jsonld(lang, url),
            'MAPW': ' '.join(map(str, MAP_WIDTHS)),
            'L30': line(30), 'L60': line(60), 'L90': line(90), 'L6060': line(60, 60), 'LMORE': line(60, more=True),
            'YEAR': str(datetime.date.today().year), 'GUIDE': '/' + GUIDE[lang],
        }
        page = pick(tpl, lang)
        page = re.sub(r'@@(\w+)@@', lambda x: vals[x.group(1)], page)
        page = pictures(add_previews(page, previews))
        page = add_counter(page, '/' + path)
        os.makedirs(os.path.join(OUT, path), exist_ok=True)
        with open(os.path.join(OUT, path, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(page)
        print(f'{path or "/"}index.html  {len(page.encode()) // 1024} KB')
        gpath = GUIDE[lang]
        areas, parks = guide_parts(spots, pens, lang)
        gvals = {**vals, 'URL': f'{SITE}/{gpath}', 'OTHER': '/' + GUIDE['en' if lang == 'ro' else 'ro'],
                 'JSONLD': guide_jsonld(lang, f'{SITE}/{gpath}', url), 'CSS': pick(css, lang), 'FONTS': fonts, 'BAR': re.sub(r'@@WA@@', vals['WA'], pick(bar, lang)),
                 'SYMBOLS': re.sub(r'@@PAW@@', PAW, symbols), 'ROUTES': map_routes(m, False), 'MARKS': map_marks(m, spots, pens, lang, guide=True),
                 'AREAS': areas, 'PARKS': parks, 'NPENS': str(len(pens)), 'NPARKS': str(len(spots))}
        gpage = re.sub(r'@@(\w+)@@', lambda x: gvals[x.group(1)], pick(gtpl, lang))
        gpage = pictures(add_previews(gpage, previews))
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
