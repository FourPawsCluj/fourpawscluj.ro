#!/usr/bin/env node
/**
 * Which new pages of the site still need a social post, and starting the page-posts automation when one is live.
 * The posting itself is done by the automation's agent (kit/SOCIAL.md) through the SocialKit MCP server.
 *
 *   node seo/kit/social.mjs pending [--json]   new pages to post today, newest sitemap date first (at most social.dailyMax a day,
 *                                              default 3); --json: { business, dailyMax, postedToday, pages: [{ url, lastmod }] }
 *                                              (business null: the site has no page posts)
 *   node seo/kit/social.mjs due                exit 0 when a new page may go out today, else exit 1: the automation's precheck
 *   node seo/kit/social.mjs record <url> posted|skipped
 *   node seo/kit/social.mjs now                when a new page waits, start the automation (social.automation) now;
 *                                              the release runs this after IndexNow; never fatal for a release
 *   options: --site <site.json>, --sitemap <address|file|folder> (instead of site.json's)
 *
 * No posts for articles (Dan, 2026-12-31: "i dont need posts for blog articles", for every business). Page posts are on only
 * when site.json has social.business (the Content Engine business whose account list the posts go to) AND social.only, the list
 * of the only pages that may be posted. A page no rule of social.only takes is never offered, and `record <url> posted` refuses it.
 * A rule is { "path": "/templates/" } (every page under that path, not the path's own index page; never "/"), or, where articles live under
 * the same path, { "path": "/fonduri-europene/", "file": "src/content/fonduri/{slug}.json", "where": { "pageType": ["program", "apel"] } }:
 * the page's own content file in the repo must say so ({slug} = the one path part after "path"; no file, no post).
 *
 * A page is offered only when its live page is not noindex for Google (lib/noindex.mjs): pending, due and now read the pages
 * they would offer. A noindex page, or one that cannot be read now, takes no place of the daily share and is not recorded, so
 * a later run reads it again.
 *
 * A "new page" is a sitemap page under social.prefix (default "": the pages under no site.json "languages" prefix) that
 * was not in the sitemap when the baseline was recorded, whose sitemap date (when it has one) is not before the
 * baseline's day, and is not in the state file. The first call records the baseline (every page listed then) and finds
 * nothing new, so turning this on never floods the accounts with old pages; an old page that changes address keeps its
 * old date and stays out. At most social.dailyMax (default 3) new pages a day go out; the rest wait for the next day. The
 * cap is per account and counts every post on it (the Content Engine month post too, SOCIAL.md section 4): this script
 * counts the new pages it recorded today, and the agent subtracts what else is already on each account.
 *
 * Files in <work>: social-seen.json { "recorded": "2026-12-10", "pages": [url, …] } (the baseline) and
 * social-state.json { "<url>": "2026-12-10 posted" | "2026-12-10 skipped" } (before 1.9.0 also "2026-12-10 article 2026-12-14").
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, loadSite, option } from './lib/site.mjs';
import { readSitemap } from './lib/sitemap.mjs';
import { languageOf } from './lib/words.mjs';
import { indexable, leftOutLine } from './lib/noindex.mjs';

export const DAILY_MAX = 3;
/** The daily cap of a site: social.dailyMax (a whole number of 1 or more), else DAILY_MAX. */
export const dailyMax = (social) => {
  const n = social?.dailyMax;
  if (n === undefined || n === null || n === '') return DAILY_MAX;
  if (!Number.isInteger(n) || n < 1) throw new Error('site.json social.dailyMax must be a whole number, 1 or more');
  return n;
};
const RESULTS = ['posted', 'skipped'];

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

/** social.only: the rules of the pages that may be posted ([] = none). */
export function onlyRules(social) {
  const list = social?.only ?? [];
  const text = (v) => typeof v === 'string' && v !== '';
  const ok = (r) => r && typeof r === 'object' && text(r.path) && /^\/.+\/$/.test(r.path)
    && (r.file === undefined) === (r.where === undefined)
    && (r.file === undefined || (text(r.file) && r.file.includes('{slug}') && r.where && typeof r.where === 'object' && Object.keys(r.where).length > 0
      && Object.values(r.where).every((v) => Array.isArray(v) && v.length > 0)));
  if (!Array.isArray(list) || !list.every(ok)) {
    throw new Error('site.json social.only must be a list of { "path": "/templates/" } or { "path": "/x/", "file": "content/{slug}.json", "where": { "<field>": ["<value>"] } }');
  }
  return list;
}

/** Whether a page may be posted at all: one rule of social.only takes it. `repo` = the folder the rules' files are in. */
export function allowed(url, { origin, only = [], repo }) {
  if (!url.startsWith(`${origin}/`)) return false;
  const path = url.slice(origin.length).split('#')[0].split('?')[0];
  return only.some((r) => {
    if (!path.startsWith(r.path) || path === r.path) return false;
    if (!r.file) return true;
    const slug = path.slice(r.path.length).replace(/\/$/, '');
    if (!/^[\w-]+$/.test(slug)) return false;
    const content = readJson(join(repo, r.file.replace('{slug}', slug)), null);
    return content !== null && Object.entries(r.where).every(([field, values]) => values.includes(content[field]));
  });
}

/** New pages not handled yet that may be posted, newest sitemap date first. `pages` = Map url -> lastmod, `seen` = the baseline. */
export function pendingPages(pages, { seen, state, origin, languages, prefix, only, repo }) {
  const known = new Set(seen.pages);
  const since = seen.recorded || '';
  return [...pages]
    .filter(([url, lastmod]) => !known.has(url) && !state[url] && (!lastmod || lastmod.slice(0, 10) >= since)
      && inPrefix(url, { origin, languages, prefix }) && allowed(url, { origin, only, repo }))
    .sort((a, b) => (b[1] || '').localeCompare(a[1] || '') || a[0].localeCompare(b[0]))
    .map(([url, lastmod]) => ({ url, lastmod }));
}

/** A state value that is a post: "2026-12-10 posted" or a bare date (before 1.4.0); not "skipped", and not an old "article" record. */
const isPost = (v) => /^\S+( posted)?$/.test(v);

/** New pages recorded as posted today. */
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

async function main(argv) {
  const site = loadSite(argv);
  const social = site.social;
  const flags = ['--site', '--sitemap'];
  const [cmd, ...rest] = argv.filter((a, i) => !flags.includes(a) && !flags.includes(argv[i - 1]) && a !== '--json');
  const only = onlyRules(social);
  if (!social?.business || !only.length) {
    const json = cmd === 'pending' && argv.includes('--json');
    if (json) console.log(JSON.stringify({ business: null, dailyMax: dailyMax(social), postedToday: 0, pages: [] }, null, 1));
    (json ? console.error : console.log)(`social: site.json has no ${social?.business ? 'social.only' : 'social.business'}: no page posts for this site`);
    return cmd === 'due' ? 1 : 0;
  }
  mkdirSync(site.work, { recursive: true });
  const seenFile = join(site.work, 'social-seen.json');
  const stateFile = join(site.work, 'social-state.json');
  const state = readJson(stateFile, {});
  const today = day();

  const where = { origin: site.origin, languages: site.languages, prefix: social.prefix || '', only, repo: join(site.dir, '..') };
  if (cmd === 'record') {
    const [url, result] = rest;
    if (!url || !RESULTS.includes(result)) throw new Error('usage: social.mjs record <url> posted|skipped');
    if (!url.startsWith(site.origin)) throw new Error(`${url} is not on ${site.host}`);
    if (result === 'posted' && !allowed(url, where)) throw new Error(`${url} is not a page that may be posted (site.json social.only): nothing recorded`);
    state[url] = `${today} ${result}`;
    writeJson(stateFile, state);
    console.log(`social: ${url} ${state[url]}`);
    return 0;
  }
  if (!['pending', 'due', 'now'].includes(cmd)) throw new Error('usage: social.mjs pending [--json] | due | record <url> posted|skipped | now');

  const pages = await readSitemap(option(argv, '--sitemap') || site.sitemap);
  if (!existsSync(seenFile)) {
    writeJson(seenFile, { recorded: today, pages: [...pages.keys()].sort() });
    console.error(`social: baseline recorded (${pages.size} pages listed today); from now on a page added to the sitemap is new`);
  }
  const pending = pendingPages(pages, { seen: readJson(seenFile, { pages: [] }), state, ...where });
  const max = dailyMax(social);
  const passedOver = { noindex: 0, unread: 0 };
  const share = await todaysShare(pending, state, today, max, { left: passedOver });
  const later = pending.length - share.length - passedOver.noindex - passedOver.unread;
  const skipped = leftOutLine(passedOver);
  if (skipped) console.error(`social: ${skipped}`);

  if (cmd === 'pending') {
    if (argv.includes('--json')) console.log(JSON.stringify({ business: social.business, dailyMax: max, postedToday: postedToday(state, today), pages: share }, null, 1));
    else console.log(share.length ? share.map((p) => `${p.url}\t${p.lastmod || ''}`).join('\n') : 'social: no new page to post today');
    if (later) console.error(`social: ${later} more new page(s) wait for the next days (at most ${max} a day)`);
    return 0;
  }
  if (cmd === 'due') {
    console.log(`social: ${share.length} new page(s) to post today; ${share.length ? 'a run has work' : 'nothing to do'}`);
    return share.length ? 0 : 1;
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
