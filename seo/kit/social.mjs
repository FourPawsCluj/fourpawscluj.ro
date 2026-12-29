#!/usr/bin/env node
/**
 * Which pages of the site still need a social post, and starting the page-posts automation when a new one is live.
 * The posting itself is done by the automation's agent (kit/SOCIAL.md) through the SocialKit MCP server.
 *
 *   node seo/kit/social.mjs pending [--json]   new pages to post today, newest sitemap date first (at most social.dailyMax a day,
 *                                              default 3), then the articles to write in this run (see below); --json:
 *                                              { business, dailyMax, postedToday, pages: [{ url, lastmod }],
 *                                                articlesAhead, articles: [{ url, lastmod, why }] }
 *   node seo/kit/social.mjs due                exit 0 when a run has work (a new page waits, or fewer than ARTICLES_LOW (2)
 *                                              article posts are still ahead and an article is left), else exit 1: the precheck
 *   node seo/kit/social.mjs record <url> posted|skipped
 *   node seo/kit/social.mjs record <url> article --on <YYYY-MM-DD>   the article's post is scheduled for that day
 *   node seo/kit/social.mjs now                when a new page waits, start the automation (social.automation) now;
 *                                              the release runs this after IndexNow; never fatal for a release
 *   options: --site <site.json>, --sitemap <address|file|folder> (instead of site.json's)
 *
 * A page or article is offered only when its live page is not noindex for Google (lib/noindex.mjs): pending, due and now
 * read the pages they would offer. A noindex page, or one that cannot be read now, takes no place of the daily share and
 * is not recorded, so a later run reads it again.
 *
 * A "new page" is a sitemap page under social.prefix (default "": the pages under no site.json "languages" prefix) that
 * was not in the sitemap when the baseline was recorded, whose sitemap date (when it has one) is not before the
 * baseline's day, and is not in the state file. The first call records the baseline (every page listed then) and finds
 * nothing new, so turning this on never floods the accounts with old pages; an old page that changes address keeps its
 * old date and stays out. At most social.dailyMax (default 3) new pages a day go out; the rest wait for the next day. The
 * cap is per account and counts every post on it (the Content Engine month post too, SOCIAL.md section 4): this script
 * counts the new pages it recorded today (an article never takes a new page's place), and the agent subtracts what else is
 * already on each account.
 *
 * An "article" is an older page: in the baseline (so not new), under one of the site.json social.articles path prefixes
 * (the prefix's own index page is not one), in social.prefix, with no state entry. One article goes out a day on every
 * account of the business except Google Business, written ARTICLE_BATCH (7) at a time: a run has work when fewer than
 * ARTICLES_LOW (2) article posts are still ahead (state "<day> article <post day>", post day today or later) and an article
 * is left; it takes the next up to 7 on 7 days (Content Engine's schedule-page.mjs --kind article --no-gbp places them).
 * Order: pages the loop changed (seo/ledger.tsv rows of the last 14 days, newest first), the pages named in social.pages,
 * then the most Search Console impressions (the newest <work>/<day>/pull.json), then the sitemap order.
 *
 * Page posts are on when site.json has social.business (the Content Engine business whose account list the posts go to).
 *
 * Files in <work>: social-seen.json { "recorded": "2026-12-10", "pages": [url, …] } (the baseline) and
 * social-state.json { "<url>": "2026-12-10 posted" | "2026-12-10 skipped" | "2026-12-10 article 2026-12-14" }.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, loadSite, option } from './lib/site.mjs';
import { readSitemap } from './lib/sitemap.mjs';
import { readTsv } from './lib/tsv.mjs';
import { languageOf } from './lib/words.mjs';
import { indexable, leftOutLine } from './lib/noindex.mjs';

/** Articles written in one run, and the number of article posts still ahead under which a run has work. */
export const ARTICLE_BATCH = 7;
export const ARTICLES_LOW = 2;
export const DAILY_MAX = 3;
/** The daily cap of a site: social.dailyMax (a whole number of 1 or more), else DAILY_MAX. */
export const dailyMax = (social) => {
  const n = social?.dailyMax;
  if (n === undefined || n === null || n === '') return DAILY_MAX;
  if (!Number.isInteger(n) || n < 1) throw new Error('site.json social.dailyMax must be a whole number, 1 or more');
  return n;
};
const RESULTS = ['posted', 'skipped', 'article'];

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const writeJson = (file, value) => {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 1)}\n`);
  renameSync(`${file}.tmp`, file);
};

/** Whether a page belongs to the language version the posts are in: its languages prefix equals social.prefix ("" = none). */
export const inPrefix = (url, { origin, languages = {}, prefix = '' }) => {
  const path = url.startsWith(origin) ? url.slice(origin.length) || '/' : null;
  return path !== null && languageOf(path, languages) === prefix;
};

/** New pages not handled yet, newest sitemap date first. `pages` = Map url -> lastmod, `seen` = the baseline. */
export function pendingPages(pages, { seen, state, origin, languages, prefix }) {
  const known = new Set(seen.pages);
  const since = seen.recorded || '';
  return [...pages]
    .filter(([url, lastmod]) => !known.has(url) && !state[url] && (!lastmod || lastmod.slice(0, 10) >= since)
      && inPrefix(url, { origin, languages, prefix }))
    .sort((a, b) => (b[1] || '').localeCompare(a[1] || '') || a[0].localeCompare(b[0]))
    .map(([url, lastmod]) => ({ url, lastmod }));
}

/** A state value: "2026-12-10 skipped", "2026-12-10 article 2026-12-14" (post day last), or a post: "2026-12-10 posted" or a bare date (before 1.4.0). */
const isSkipped = (v) => v.endsWith(' skipped');
const isArticle = (v) => /^\S+ article \S+$/.test(v);
const isPost = (v) => !isSkipped(v) && !isArticle(v);

/** New pages recorded as posted today (an article never counts: it takes no new page's place). */
export const postedToday = (state, today) => Object.values(state).filter((v) => isPost(v) && v.slice(0, 10) === today).length;

/** New pages that may still go out today: the daily cap minus the new pages posted today. */
export const todaysRoom = (state, today, max = DAILY_MAX) => Math.max(0, max - postedToday(state, today));

/** The first `n` of an async list, read no further than that. */
async function first(n, list) {
  const out = [];
  if (n < 1) return out;
  for await (const item of list) {
    if (out.push(item) === n) break;
  }
  return out;
}

/** Today's new pages: the first of `pending` that are not noindex, as many as the daily cap still allows. */
export const todaysShare = (pending, state, today, max = DAILY_MAX, { fetchImpl, left = { noindex: 0, unread: 0 } } = {}) =>
  first(todaysRoom(state, today, max), indexable(pending, { fetchImpl, left }));

/** Article posts still ahead: recorded with a post day of today or later. */
export const articlesAhead = (state, today) => Object.values(state).filter((v) => isArticle(v) && v.split(' ')[2] >= today).length;

const trimUrl = (u) => u.split('#')[0].split('?')[0];

/**
 * Articles left, in the order of the header: older pages (in the baseline) under a social.articles prefix, in the language
 * version, with no state entry. `ledger` = rows of seo/ledger.tsv, `impressions` = Map url -> Search Console impressions.
 */
export function pendingArticles(pages, { seen, state, origin, languages, prefix, articles = [], ledger = [], named = [], impressions = new Map(), today }) {
  const known = new Set(seen.pages);
  const path = (url) => url.slice(origin.length) || '/';
  const left = [...pages].filter(([url]) => known.has(url) && !state[url] && inPrefix(url, { origin, languages, prefix })
    && articles.some((p) => path(url).startsWith(p) && path(url) !== p));
  const since = day(-14, new Date(`${today}T00:00:00Z`));
  const changed = new Map(); // url -> newest change date
  for (const r of ledger) {
    if (r.date < since) continue;
    const url = `${origin}${r.page}`;
    if (!changed.has(url) || changed.get(url) < r.date) changed.set(url, r.date);
  }
  const named_ = new Map(named.map((u, i) => [u.startsWith('/') ? `${origin}${u}` : u, i]));
  const rank = ([url]) => changed.has(url) ? [0, changed.get(url)] : named_.has(url) ? [1, named_.get(url)] : impressions.has(url) ? [2, impressions.get(url)] : [3, 0];
  return left
    .map(([url, lastmod]) => {
      const [group, key] = rank([url]);
      const why = ['changed by the loop', 'named in social.pages', 'search impressions', 'sitemap order'][group];
      return { url, lastmod, group, key, why };
    })
    .sort((x, y) => x.group - y.group
      || (x.group === 0 ? y.key.localeCompare(x.key) : x.group === 1 ? x.key - y.key : x.group === 2 ? y.key - x.key : 0)
      || x.url.localeCompare(y.url))
    .map(({ url, lastmod, why }) => ({ url, lastmod, why }));
}

/** Impressions per page address from the newest <work>/<day>/pull.json (an empty map when there is none). */
export function impressionsOf(work) {
  if (!existsSync(work)) return new Map();
  const days = readdirSync(work).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && existsSync(join(work, d, 'pull.json'))).sort();
  const map = new Map();
  if (!days.length) return map;
  for (const r of JSON.parse(readFileSync(join(work, days.at(-1), 'pull.json'), 'utf8')).gsc || []) {
    const url = trimUrl(r.page);
    map.set(url, (map.get(url) || 0) + r.impressions);
  }
  return map;
}

/** social.articles: path prefixes like "/ghiduri/". */
export function articlePrefixes(social) {
  const list = social?.articles ?? [];
  if (!Array.isArray(list) || list.some((p) => typeof p !== 'string' || !p.startsWith('/') || !p.endsWith('/'))) {
    throw new Error('site.json social.articles must be a list of path prefixes like "/ghiduri/"');
  }
  return list;
}

/**
 * A run has work when a new page may go out today, or when fewer than ARTICLES_LOW article posts are still ahead and an
 * article that is not noindex is left (`articlesLeft`).
 */
export const isDue = (share, ahead, articlesLeft) => share.length > 0 || (ahead < ARTICLES_LOW && articlesLeft > 0);

async function main(argv) {
  const site = loadSite(argv);
  const social = site.social;
  const flags = ['--site', '--sitemap', '--on'];
  const [cmd, ...rest] = argv.filter((a, i) => !flags.includes(a) && !flags.includes(argv[i - 1]) && a !== '--json');
  if (!social?.business) {
    console.log('social: site.json has no social.business: no page posts for this site');
    return cmd === 'due' ? 1 : 0;
  }
  mkdirSync(site.work, { recursive: true });
  const seenFile = join(site.work, 'social-seen.json');
  const stateFile = join(site.work, 'social-state.json');
  const state = readJson(stateFile, {});
  const today = day();

  if (cmd === 'record') {
    const [url, result] = rest;
    const on = option(argv, '--on');
    if (!url || !RESULTS.includes(result)) throw new Error('usage: social.mjs record <url> posted|skipped|article --on <YYYY-MM-DD>');
    if (!url.startsWith(site.origin)) throw new Error(`${url} is not on ${site.host}`);
    if (result === 'article' && !/^\d{4}-\d{2}-\d{2}$/.test(on || '')) throw new Error('record <url> article needs --on <the day its post is scheduled for>');
    state[url] = result === 'article' ? `${today} article ${on}` : `${today} ${result}`;
    writeJson(stateFile, state);
    console.log(`social: ${url} ${state[url]}`);
    return 0;
  }
  if (!['pending', 'due', 'now'].includes(cmd)) throw new Error('usage: social.mjs pending [--json] | due | record <url> posted|skipped|article --on <day> | now');

  const pages = await readSitemap(option(argv, '--sitemap') || site.sitemap);
  if (!existsSync(seenFile)) {
    writeJson(seenFile, { recorded: today, pages: [...pages.keys()].sort() });
    console.error(`social: baseline recorded (${pages.size} pages listed today); from now on a page added to the sitemap is new`);
  }
  const where = { origin: site.origin, languages: site.languages, prefix: social.prefix || '' };
  const pending = pendingPages(pages, { seen: readJson(seenFile, { pages: [] }), state, ...where });
  const max = dailyMax(social);
  const passedOver = { noindex: 0, unread: 0 };
  const share = await todaysShare(pending, state, today, max, { left: passedOver });
  const later = pending.length - share.length - passedOver.noindex - passedOver.unread;
  const ahead = articlesAhead(state, today);
  const ledgerFile = join(site.dir, 'ledger.tsv');
  const left = pendingArticles(pages, {
    seen: readJson(seenFile, { pages: [] }), state, ...where, today, articles: articlePrefixes(social),
    ledger: readTsv(ledgerFile).rows, named: social.pages || [], impressions: impressionsOf(site.work),
  });
  // a run writes up to ARTICLE_BATCH articles, and only when fewer than ARTICLES_LOW article posts are still ahead
  const articles = cmd !== 'now' && ahead < ARTICLES_LOW ? await first(ARTICLE_BATCH, indexable(left, { left: passedOver })) : [];
  const skipped = leftOutLine(passedOver);
  if (skipped) console.error(`social: ${skipped}`);

  if (cmd === 'pending') {
    if (argv.includes('--json')) console.log(JSON.stringify({ business: social.business, dailyMax: max, postedToday: postedToday(state, today), pages: share, articlesAhead: ahead, articles }, null, 1));
    else {
      console.log(share.length ? share.map((p) => `${p.url}\t${p.lastmod || ''}`).join('\n') : 'social: no new page to post today');
      if (articles.length) console.log(`social: articles for this run (one a day, never Google Business):\n${articles.map((p) => `${p.url}\t${p.why}`).join('\n')}`);
    }
    if (later) console.error(`social: ${later} more new page(s) wait for the next days (at most ${max} a day)`);
    return 0;
  }
  if (cmd === 'due') {
    const due = isDue(share, ahead, articles.length);
    console.log(`social: ${share.length} new page(s) to post today; ${ahead} article post(s) ahead, ${left.length} article(s) left; ${due ? 'a run has work' : 'nothing to do'}`);
    return due ? 0 : 1;
  }
  // now
  if (!share.length) {
    console.log('social: no new page to post today; the page-posts automation is not started');
    return 0;
  }
  if (!social.automation) {
    console.log(`social: ${share.length} new page(s) wait, but site.json has no social.automation: they go out on the automation's next scheduled run`);
    return 0;
  }
  execFileSync('orca', ['automations', 'run', social.automation], { stdio: 'inherit', timeout: 60_000 });
  console.log(`social: ${share.length} new page(s) wait; page-posts automation ${social.automation} started`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    console.error(`social: ${e.message}`);
    process.exitCode = 2;
  });
}
