#!/usr/bin/env node
/**
 * Picks this week's pages to improve: the keywords with a chance, one per page, at most --max (default 5).
 *
 * A keyword has a chance when:
 *   rank     Google shows the page on average at position 4 to 20 for it, with at least --min impressions
 *            (default 10) in the 28 days: close enough to the top 3 that a better page can move it;
 *   snippet  it sits in the top 3 with at least 50 impressions but gets fewer than half the clicks that position
 *            usually gets (the title and description are the fix, not the text);
 *   competing the map gives the keyword to a page Google does not rank for it, while it ranks another page of the
 *            site by the rules above (decide which page owns it; the other links to it);
 *   business a main keyword of the map with source business that is not in the top 3 (it may have no impression yet).
 * The page is the one the keyword map names; a keyword not in the map goes to the page Google shows most for it, only
 * when that page has no main keyword in the map yet. A keyword the map marks "also" is never picked: it rides on its
 * page's main keyword. Numbers are that page's own,
 * every spelling of the keyword counted (lib/words.mjs).
 * Left out: pages changed today or still measured for a change in the ledger, by today's date (one change per page at a time, so its
 * effect can be told apart; lib/result.mjs), pages whose newest ledger row says they were removed, addresses outside the site or under an excluded path, and keywords holding every word of a site.json "brand" name, in any order.
 * Order: by the keyword's impressions on the whole site, most first; business keywords after them.
 *
 * Usage: node seo/kit/pick.mjs [--pull <work>/<date>/pull.json] [--max 5] [--min 10] [--site <site.json>]
 * Writes picks.json and picks.md next to the pull.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, loadSite, localDay, option } from './lib/site.mjs';
import { readTsv } from './lib/tsv.mjs';
import { measured, readLedger, samePage, isPage } from './lib/result.mjs';
import { languageOf, normalize, totals } from './lib/words.mjs';

/** Share of clicks a top-3 position usually gets; a snippet pick is under half of it. */
const USUAL_CTR = { 1: 0.28, 2: 0.15, 3: 0.1 };

/** rank or snippet, by the rules above, or null. */
function chance({ impressions, clicks, position }, min) {
  if (position === null) return null;
  if (position >= 3.5 && position <= 20.5 && impressions >= min) return 'rank';
  if (position < 3.5 && impressions >= 50 && clicks / impressions < USUAL_CTR[Math.max(1, Math.round(position))] / 2) return 'snippet';
  return null;
}

export function pick({ gsc, map = [], ledger = [], origin, exclude = [], brand = [], languages = {}, max = 5, min = 10, today = localDay() }) {
  const path = (url) => (url.startsWith(origin) ? url.slice(origin.length) || '/' : null);
  /** One keyword per language: the key of a keyword on a page. */
  const key = (keyword, page) => `${languageOf(page, languages)}|${normalize(keyword)}`;
  /** Each page's newest ledger row (of one day: the later line). */
  const newest = new Map();
  for (const r of ledger.filter(isPage).sort((a, b) => a.date.localeCompare(b.date))) newest.set(samePage(r.page), r);
  const busy = (page) => {
    const last = newest.get(samePage(page));
    return last?.removed === 'yes' || last?.date === today || measured(ledger, page, today) !== null;
  };
  const mapped = new Map(map.map((r) => [key(r.keyword, r.page), r]));
  const mainOf = new Set(map.filter((r) => r.role === 'main').map((r) => r.page));
  const brandWords = brand.map((b) => normalize(b).split(' ').filter(Boolean)).filter((w) => w.length);
  const byQuery = new Map();
  for (const r of gsc) {
    const page = path(r.page);
    if (!page) continue;
    const k = key(r.query, page);
    if (!byQuery.has(k)) byQuery.set(k, { keyword: r.query, rows: [] });
    byQuery.get(k).rows.push(r);
  }
  /** The page Google shows most for a keyword's rows, and the rows of one page. */
  const shownOf = (rows) => {
    const per = new Map();
    for (const r of rows) per.set(path(r.page), (per.get(path(r.page)) || 0) + r.impressions);
    return [...per].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const on = (rows, page) => rows.filter((r) => path(r.page) === page);

  const candidates = [];
  for (const [k, { keyword, rows }] of byQuery) {
    const words = new Set(k.slice(k.indexOf('|') + 1).split(' '));
    if (brandWords.some((b) => b.every((w) => words.has(w)))) continue;
    const m = mapped.get(k);
    if (m && m.role !== 'main') continue; // an "also" keyword rides on its page's main keyword, never retitles it
    const shownPage = shownOf(rows);
    const page = m?.page || shownPage;
    if (!page) continue;
    if (!m && mainOf.has(page)) continue; // the page is built for its main keyword; this one is body text at most
    const own = totals(on(rows, page));
    let kind = chance(own, min);
    if (!kind && m && shownPage && shownPage !== page && chance(totals(on(rows, shownPage)), min)) kind = 'competing';
    if (!kind) continue;
    candidates.push({ kind, keyword: m?.keyword || keyword, page, lang: languageOf(page, languages), ...own, shownPage, inMap: Boolean(m), all: totals(rows).impressions });
  }
  candidates.sort((a, b) => b.all - a.all);
  for (const r of map) {
    if (r.role !== 'main' || r.source !== 'business') continue;
    if (candidates.some((x) => key(x.keyword, x.page) === key(r.keyword, r.page))) continue;
    const rows = byQuery.get(key(r.keyword, r.page))?.rows || [];
    const own = totals(on(rows, r.page));
    if (own.position !== null && own.position < 3.5) continue;
    candidates.push({ kind: 'business', keyword: r.keyword, page: r.page, lang: languageOf(r.page, languages), ...own, shownPage: shownOf(rows), inMap: true, all: totals(rows).impressions });
  }
  const picks = [];
  const pages = new Set();
  for (const c of candidates) {
    if (picks.length >= max) break;
    if (busy(c.page) || pages.has(c.page) || exclude.some((p) => c.page.startsWith(p))) continue;
    pages.add(c.page);
    picks.push(c);
  }
  return picks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const site = loadSite(argv);
  const pullFile = option(argv, '--pull') || join(site.work, day(), 'pull.json');
  const { gsc } = JSON.parse(readFileSync(pullFile, 'utf8'));
  const ledger = join(site.dir, 'ledger.tsv');
  const picks = pick({
    gsc,
    map: readTsv(join(site.dir, 'keywords.tsv')).rows,
    ledger: existsSync(ledger) ? readLedger(ledger) : [],
    origin: site.origin,
    exclude: site.indexnow.exclude || [],
    brand: site.brand || [],
    languages: site.languages || {},
    max: Number(option(argv, '--max') || 5),
    min: Number(option(argv, '--min') || 10),
  });
  const dir = dirname(pullFile);
  writeFileSync(join(dir, 'picks.json'), JSON.stringify(picks, null, 1));
  const md = ['| kind | keyword | page | position | impressions | clicks | Google shows |', '|---|---|---|---|---|---|---|',
    ...picks.map((p) => `| ${p.kind} | ${p.keyword} | ${p.page} | ${p.position ?? '-'} | ${p.impressions} | ${p.clicks} | ${p.shownPage && p.shownPage !== p.page ? `${p.shownPage} (another page)` : ''} |`)];
  writeFileSync(join(dir, 'picks.md'), `${md.join('\n')}\n`);
  console.log(`pick: ${picks.length} page(s) -> ${join(dir, 'picks.md')}\n${md.join('\n')}`);
}
