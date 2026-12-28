"""Builds the site into _site/ (what GitHub Pages publishes).

    python3 -I tools/build.py

Inputs: src/page.html (one template for both languages), src/guide.html (the frame of the two guide pages, which reuses
page.html's fonts, CSS, icons, card and map script) with src/pens.html and src/parks.html, src/spots.json (parks), src/pens.json (dog pens),
tools/map/map.json (map shapes from tools/map/gen.py), src/static/ (icons, robots, CNAME…).
Text in the template is written {{Romanian||English}}; @@NAME@@ marks values filled in here.
"""
import itertools, math, datetime, hashlib, html, json, os, random, re, shutil, sys, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '_site')
SITE = 'https://fourpawscluj.ro'
PHONE = '40746048445'
VIEWBOX = (0, -30, 1000, 630)  # x, y, w, h in map units: the painted part of the city (page.html's .plane shows it; its CSS uses the same numbers)
PAW = ('M12 13.5c-2.6 0-5.5 2.6-5.5 5 0 1.6 1.3 2.5 2.8 2.5 1.2 0 1.8-.6 2.7-.6s1.5.6 2.7.6c1.5 0 2.8-.9 2.8-2.5 '
       '0-2.4-2.9-5-5.5-5ZM6.2 12.3c1.3-.4 1.9-2 1.4-3.5-.5-1.6-1.9-2.5-3.2-2.1-1.3.4-1.9 2-1.4 3.5.5 1.6 1.9 2.5 '
       '3.2 2.1Zm11.6 0c1.3.4 2.7-.5 3.2-2.1.5-1.5-.1-3.1-1.4-3.5-1.3-.4-2.7.5-3.2 2.1-.5 1.5.1 3.1 1.4 3.5ZM9.4 '
       '8.4c1.4 0 2.4-1.5 2.4-3.3S10.8 2 9.4 2 7 3.4 7 5.1s1 3.3 2.4 3.3Zm5.2 0c1.4 0 2.4-1.5 2.4-3.3S16 2 14.6 '
       '2s-2.4 1.4-2.4 3.1 1 3.3 2.4 3.3Z')
ARROW = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7h9.5M7.5 3l4 4-4 4"/></svg>'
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
    """The rectangle (in px, y down) of a park's name around its dot; `side` is one of "home" in src/spots.json."""
    w = len(name) * (8.8 if wide else 7.7)
    left, top = {'r': (x + 14, y - 16), 'u': (x + 14, y - 34), 'l': (x - 14 - w, y - 16), 'b': (x - w / 2, y + 12), 't': (x - w / 2, y - 48), 'e': (x + 16 - w, y + 12)}[side]
    return left - 15, top - 12, left + w + 15, top + 48


def turn(x, y, view):
    """Map units to pixels as the view shows them (the phone's map is turned a quarter); unturn goes back."""
    px = VIEWS[view]
    return [-y * px, x * px] if view == 'phone' else [x * px, y * px]


def unturn(x, y, view):
    px = VIEWS[view]
    return (y / px, -x / px) if view == 'phone' else (x / px, y / px)


def park_places(m, spots, view, gap=0):
    """Each park's dot in the view's pixels. A park beyond the edge of the phone's or tablet's map stands at the edge ("edge"
    in src/spots.json) with an arrow. With `gap`, dots closer than that move apart, so a finger hits one alone."""
    at = {k: turn(*(s.get('edge', {}).get(view) or (m['routes'][k]['c'] if k in m['routes'] else project(s['lat'], s['lon'], m))), view)
          for k, s in spots.items()}
    for _ in range(500):
        moved = False
        for a, b in itertools.combinations(at.values(), 2):
            dx, dy = a[0] - b[0], a[1] - b[1]
            d = math.hypot(dx, dy)
            if d < gap - .3:
                sx, sy = dx / d * (gap - d) / 2, dy / d * (gap - d) / 2
                a[0], a[1], b[0], b[1], moved = a[0] + sx, a[1] + sy, b[0] - sx, b[1] - sy, True
        if not moved:
            return at
    sys.exit(f'the parks do not find room on the {view} map')


def pen_places(m, spots, pens):
    """Each pen's place in map units, once per view, moved as little as it takes for a finger to hit it alone: off the park
    names, 34 px from a park dot and 32 px from the next pen."""
    out = {}
    for i, view in enumerate(VIEWS):
        at = {k: turn(*project(p['lat'], p['lon'], m), view) for k, p in pens.items()}
        dots = park_places(m, spots, view)
        boxes = [label_box(*dots[k], s['home'][i], map_name(s), view == 'wide') for k, s in spots.items()]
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
            sys.exit(f'the dog pens do not find room on the {view} map: change "home" of a park in src/spots.json')
        for k, a in at.items():
            out[k, view] = unturn(*a, view)
    return out


def map_name(s):
    return s.get('short', s['name'])


# The parks page's map at the narrowest screen of each view, where names fit worst: pixels per map unit, size of the names, what the
# screen shows of the map (left, top, right, bottom in map units, turned as the view is) and how far its heading reaches (right, bottom).
NARROW = {'phone': (.7056, 13.5, (-534, 0, -81, 940), (-120, 146)), 'tablet': (.896, 15.5, (130, -30, 844, 530), (514, 135)), 'wide': (1, 17, (60, -30, 959, 528), (460, 140))}


def name_sides(spots, names, dots, view):
    """Where each name stands on the parks page's map: r, l, b or t (see the CSS in page.html), or 0 where it would cover or touch
    a dot, another name, the heading or the edge; such a park shows its name on the card. The main parks go first."""
    px, font, (left, top, right, bottom), head = NARROW[view]
    at = {k: (x * px / VIEWS[view], y * px / VIEWS[view]) for k, (x, y) in dots.items()}
    high, taken = font * 1.12, (left * px, top * px, head[0] * px, head[1] * px)
    fits = {}
    for k, s in spots.items():
        (x, y), w = at[k], len(names[k]) * font * .53
        gap = 18 if view in s.get('edge', {}) else 12
        boxes = {'r': (x + 14, y - 9), 'l': (x - gap - 2 - w, y - 9), 'b': (x - w / 2, y + 12), 't': (x - w / 2, y - 12 - high)}
        fits[k] = [(side, (a, b, a + w, b + high)) for side, (a, b) in boxes.items() if not (view in s.get('edge', {}) and side != 'l')
                   and a > left * px + 4 and a + w < right * px - 4 and b > top * px and b + high < bottom * px
                   and not (a < taken[2] and b < taken[3])
                   and not any(a - 13 < u < a + w + 13 and b - 11 < v < b + high + 11 for o, (u, v) in at.items() if o != k)]
    best, dice = (-1, {}), random.Random(1)
    for _ in range(400):  # the order decides which names fit, so many orders are tried
        done, sides = [], {}
        for k in sorted(spots, key=lambda k: dice.random() * (1 + len(fits[k]))):
            for side, q in fits[k]:
                if not any(q[0] - 6 < o[2] and o[0] < q[2] + 6 and q[1] - 1 < o[3] and o[1] < q[3] + 1 for o in done):
                    done.append(q)
                    sides[k] = side
                    break
        best = max(best, (sum(3 if 'home' in spots[k] else 1 for k in sides), sides), key=lambda x: x[0])
    return {k: best[1].get(k, '0') for k in spots}


def style(places, k):
    return 'style="' + ';'.join(f'--{v}x:{places[k, view][0]:.1f};--{v}y:{places[k, view][1]:.1f}' for v, view in zip(('', 't', 'w'), VIEWS)) + '"'


def pen_marks(m, spots, pens, lang, link=False):
    """The dog pens' paws over the map: buttons that open the card, or links into the list on the pens page."""
    places, out = pen_places(m, spots, pens), []
    for k, p in pens.items():
        what = f'class="pen" {style(places, k)} aria-label="{"Țarc câini" if lang == "ro" else "Dog pen"}: {html.escape(p["name"])}"'
        icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#paw"/></svg>'
        out.append(f'<a href="#{k}" {what}>{icon}</a>' if link else f'<button type="button" data-k="{k}" {what}>{icon}</button>')
    return '\n'.join(out)


def park_marks(m, spots, lang, link='', page=False):
    """The parks' dots with their names. With `link` (the parks page's path) they lead to the park there instead of opening the
    card. `page`: the map of the parks page, where all parks stand and only the names that fit show."""
    dots = {view: park_places(m, spots, view, 36 if page else 0) for view in VIEWS}
    places = {(k, view): unturn(*a, view) for view in VIEWS for k, a in dots[view].items()}
    names = {k: map_name(s).removeprefix('Parcul ') if page else map_name(s) for k, s in spots.items()}  # "Parcul" 20 times over says nothing
    sides = {view: name_sides(spots, names, dots[view], view) if page else {k: s['home'][i] for k, s in spots.items()} for i, view in enumerate(VIEWS)}
    out = []
    for k, s in spots.items():
        off = ''.join(f' off-{v[0]}' for v in s.get('edge', {}))
        what = f'class="spot {" ".join(f"{v[0]}-{sides[v][k]}" for v in VIEWS)}{off}" {style(places, k)}'
        cost = f'{s[lang]["dur"]}, {s["price"]} lei'
        name = f'<b>{html.escape(names[k])}</b>'
        text = f'<i>{ARROW if off else ""}</i><span>{name if page else f"{name} <small>{cost}</small>"}</span>'
        if page:
            what += f' aria-label="{html.escape(s["name"])}, {cost}"'
        out.append(f'<a href="{link}#parc-{k}" {what}>{text}</a>' if link else f'<button type="button" data-k="{k}" {what}>{text}</button>')
    return '\n'.join(out)


def area_name(a, lang):
    return a if lang == 'ro' else AREA_EN.get(a, a)


def hello(s, lang):
    """The WhatsApp message of a walk in this park."""
    t = s[lang]
    return (f'Bună! Aș vrea o plimbare {t.get("in", "în " + s["name"])} ({t["dur"]}).' if lang == 'ro'
            else f"Hi! I'd like a walk {t.get('in', 'in ' + s['name'])} ({t['dur']}).")


def card_texts(spots, pens, lang, photos):
    """What the map's card says about each park and pen, for the script in page.html."""
    ro = lang == 'ro'
    out = {k: {'name': s['name'], 'tags': ', '.join([area_name(s['area'], lang), *s[lang]['tags']]), 'desc': s[lang]['desc'],
               'price': s['price'], 'dur': s[lang]['dur'], 'hi': hello(s, lang),
               **({'photo': 'foto' if ro else 'photo'} if f'{k}-1' in photos else {})} for k, s in spots.items()}
    for k, p in pens.items():
        n, a = p['name'], area_name(p['area'], lang)
        out[k] = ({'name': f'Țarc câini · {n}', 'tags': f'{a}, țarc împrejmuit, fără lesă', 'hi': f'Bună! Aș vrea o plimbare cu alergare în țarcul de câini ({n}).',
                   'desc': 'Spațiu împrejmuit al primăriei, unde câinele aleargă liber. Îl includ în plimbare, la cerere.'} if ro else
                  {'name': f'Dog pen · {n}', 'tags': f'{a}, fenced, off-leash', 'hi': f"Hi! I'd like a walk with off-leash time in the dog pen ({n}).",
                   'desc': 'A fenced city area where your dog runs free. I add it to a walk on request.'})
    return json.dumps(out, ensure_ascii=False)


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
    return ''.join(f'<li><a href="/{GUIDES["pens"][lang]}#{k}">{html.escape(p["name"])}</a></li>' for k, p in sorted(pens.items(), key=lambda kv: kv[1]['name']))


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


GUIDES = {'pens': {'ro': 'tarcuri-caini-cluj/', 'en': 'en/dog-parks-cluj/'}, 'parks': {'ro': 'parcuri-caini-cluj/', 'en': 'en/parks-for-dog-walks-cluj/'}}
AREA_EN = {'Centru': 'Centre'}


def maps_link(p):
    return f'https://www.google.com/maps/search/?api=1&query={p["lat"]},{p["lon"]}'


def by_area(items, lang):
    """[(area's name, [(key, item), ...]), ...], both in alphabetical order."""
    out = {}
    for k, x in sorted(items.items(), key=lambda kv: kv[1]['name'].translate(PLAIN)):
        out.setdefault(area_name(x['area'], lang), []).append((k, x))
    return sorted(out.items(), key=lambda kv: kv[0].translate(PLAIN))


PLAIN = str.maketrans('ĂÂÎȘȚăâîșț', 'AAISTaaist')


def pen_list(pens, lang):
    approx = 'poziție aproximativă' if lang == 'ro' else 'approximate position'
    nav = 'Deschide în Google Maps' if lang == 'ro' else 'Open in Google Maps'
    return ''.join(
        f'<div class="area"><h3>{html.escape(a)}</h3><ul>'
        + ''.join(f'<li id="{k}"><b>{html.escape(p["name"])}</b><a href="{maps_link(p)}" target="_blank" rel="noopener">{nav}</a>'
                  + (f'<small>{approx}</small>' if 'osm' not in p else '')
                  + (f'<span class="note">{html.escape(p["notes"][lang])}</span>' if p.get('notes') else '') + '</li>' for k, p in ps)
        + '</ul></div>' for a, ps in by_area(pens, lang))


def park_list(spots, lang):
    def one(k, s):
        t = s[lang]
        return (f'<article class="pk" id="parc-{k}"><h4>{html.escape(s["name"])}</h4><p class="tags">{html.escape(", ".join(t["tags"]))}</p>'
                f'<p>{html.escape(t["desc"])}</p><p class="meta"><b>{s["price"]} lei</b> / {t["dur"]}</p>{line(int(t["dur"].split()[0]))}'
                f'<a class="btn dark" href="{html.escape(wa(hello(s, lang)))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#wa"/></svg>'
                f'{"Vreau o plimbare aici" if lang == "ro" else "Book a walk here"}</a></article>')
    return ''.join(f'<div class="area"><h3>{html.escape(a)}</h3>{"".join(one(k, s) for k, s in ps)}</div>' for a, ps in by_area(spots, lang))


def guide_jsonld(name, url, home):
    return json.dumps({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Four Paws Cluj', 'item': home},
        {'@type': 'ListItem', 'position': 2, 'name': name, 'item': url},
    ]}, ensure_ascii=False)


def fill(template, vals):
    """@@NAME@@ marks become values, also the marks inside a value."""
    while '@@' in template:
        template = re.sub(r'@@(\w+)@@', lambda x: vals[x.group(1)], template)
    return template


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
    main = {k: s for k, s in spots.items() if 'home' in s}  # the parks on the home page's map, each with a walk drawn
    if set(main) != set(m['routes']):
        sys.exit(f'the parks with "home" in spots.json {sorted(main)} and map.json routes {sorted(m["routes"])} differ')
    check_map_images(m)
    tpl = read('src', 'page.html')
    gtpl = read('src', 'guide.html')
    def part(name):
        return re.search(rf'<!-- {name} -->\n(.*?)<!-- /{name} -->', tpl, re.S).group(1)
    css = re.search(r'<style>\n(:root.*?)</style>', tpl, re.S).group(1)
    fonts = re.search(r'<!-- fonts -->.*?<!-- /fonts -->', tpl, re.S).group(0)
    symbols = re.search(r'<svg width="0" height="0".*?</svg>', tpl, re.S).group(0)
    frames = {}  # the two guide pages: "name: text" lines, an empty line, then <main>
    for name in GUIDES:
        head, body = read('src', name + '.html').split('\n\n', 1)
        frames[name] = {**{k.upper(): v for k, v in (x.split(': ', 1) for x in head.split('\n'))}, 'MAIN': body}
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, 'src', 'static'), OUT)
    def write(path, page):
        page = add_counter(pictures(add_previews(page, previews)), '/' + path)
        os.makedirs(os.path.join(OUT, path), exist_ok=True)
        with open(os.path.join(OUT, path, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(page)
        print(f'{path or "/"}index.html  {len(page.encode()) // 1024} KB')
    for lang, path in (('ro', ''), ('en', 'en/')):
        url, other = f'{SITE}/{path}', 'en' if lang == 'ro' else 'ro'
        general = 'Bună ziua! Aș vrea o întâlnire pentru a discuta despre animalul meu.' if lang == 'ro' else "Hello! I'd like to meet to talk about my pet."
        vals = {
            'URL': url, 'SITE': SITE, 'ROOT': '/', 'HOME': '/' + path,
            'OTHER': '/en/' if lang == 'ro' else '/', 'WA': html.escape(wa(general)),
            'WAVISIT': html.escape(wa('Bună! Aș vrea o vizită la domiciliu pentru animalul meu.' if lang == 'ro'
                                      else "Hi! I'd like a home visit for my pet.")),
            'FBREVIEW': html.escape(FB_REVIEW), 'FBICON': ICONS['Facebook'],
            'VIEWBOX': ' '.join(map(str, VIEWBOX)), 'ROUTES': map_routes(m, True),
            'MARKS': pen_marks(m, main, pens, lang) + park_marks(m, main, lang), 'MARKSJSON': card_texts(main, pens, lang, previews),
            'PENLINKS': pen_links(pens, lang), 'PAW': PAW, 'SOCIALLINKS': social_links(),
            'PREVIEWSJSON': json.dumps({k: v for k, v in previews.items() if k.rsplit('-', 1)[0] in main}), 'JSONLD': jsonld(lang, url),
            'MAPW': ' '.join(map(str, MAP_WIDTHS)),
            'L30': line(30), 'L60': line(60), 'L90': line(90), 'L6060': line(60, 60), 'LMORE': line(60, more=True),
            'YEAR': str(datetime.date.today().year), 'GUIDE': '/' + GUIDES['pens'][lang], 'PARKSPAGE': '/' + GUIDES['parks'][lang],
        }
        write(path, fill(pick(tpl, lang), vals))
        parks_page = '/' + GUIDES['parks'][lang]
        own = {
            'pens': {'ROUTES': map_routes(m, False), 'MARKS': pen_marks(m, main, pens, lang, link=True) + park_marks(m, main, lang, link=parks_page),
                     'AREAS': pen_list(pens, lang), 'SCRIPT': "<script>new IntersectionObserver(([e]) => document.getElementById('bar').classList.toggle('show', !e.isIntersecting)).observe(document.querySelector('.g-head'));</script>"},
            'parks': {'MARKS': park_marks(m, spots, lang, page=True), 'MARKSJSON': card_texts(spots, {}, lang, ()), 'PREVIEWSJSON': '{}',
                      'PARKS': park_list(spots, lang), 'CARD': pick(part('card'), lang), 'SCRIPT': part('map script')},
        }
        for name, sibling in (('pens', 'parks'), ('parks', 'pens')):
            gpath, frame = GUIDES[name][lang], {k: pick(v, lang) for k, v in frames[name].items()}
            write(gpath, fill(pick(gtpl, lang), {
                **vals, **frame, **own[name], 'URL': f'{SITE}/{gpath}', 'OTHER': '/' + GUIDES[name][other], 'PATHRO': GUIDES[name]['ro'], 'PATHEN': GUIDES[name]['en'],
                'SIBLING': '/' + GUIDES[sibling][lang], 'SIBLINGNAME': pick(frames[sibling]['CRUMB'], lang), 'JSONLD': guide_jsonld(frame['CRUMB'], f'{SITE}/{gpath}', url),
                'CSS': pick(css, lang), 'FONTS': fonts, 'BAR': pick(part('bar'), lang), 'SYMBOLS': symbols, 'NPENS': str(len(pens)), 'NPARKS': str(len(spots))}))
    today = datetime.date.today().isoformat()
    urls = ''
    for pair in (('', 'en/'), *((g['ro'], g['en']) for g in GUIDES.values())):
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
