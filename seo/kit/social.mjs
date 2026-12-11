#!/usr/bin/env node
/**
 * Which pages of the site still need a social post, and starting the page-posts automation when a new one is live.
 * The posting itself is done by the automation's agent (kit/SOCIAL.md) through the SocialKit MCP server.
 *
 *   node seo/kit/social.mjs pending [--json]   new pages to post today, newest sitemap date first (at most social.dailyMax a day,
 *                                              default 3); --json: { business, dailyMax, postedToday, pages: [{ url, lastmod }] }
 *   node seo/kit/social.mjs due                exit 0 when a run has work (a new page waits, or no page was posted in
 *                                              the last 7 days and an unposted page is left), else exit 1: the precheck
 *   node seo/kit/social.mjs record <url> posted|skipped
 *   node seo/kit/social.mjs now                when a new page waits, start the automation (social.automation) now;
 *                                              the release runs this after IndexNow; never fatal for a release
 *   options: --site <site.json>, --sitemap <address|file|folder> (instead of site.json's)
 *
 * A "new page" is a sitemap page under social.prefix (default "": the pages under no site.json "languages" prefix) that
 * was not in the sitemap when the baseline was recorded, whose sitemap date (when it has one) is not before the
 * baseline's day, and is not in the state file. The first call records the baseline (every page listed then) and finds
 * nothing new, so turning this on never floods the accounts with old pages; an old page that changes address keeps its
 * old date and stays out. At most social.dailyMax (default 3) new pages a day go out; the rest wait for the next day. The
 * cap is per account and counts every post on it (the Content Engine month post too, SOCIAL.md section 4): this script
 * counts the pages it recorded today, and the agent subtracts what else is already on each account.
 *
 * Page posts are on when site.json has social.business (the Content Engine business whose account list the posts go to).
 *
 * Files in <work>: social-seen.json { "recorded": "2026-12-10", "pages": [url, …] } (the baseline) and
 * social-state.json { "<url>": "2026-12-10 posted" | "2026-12-10 skipped" }.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, loadSite, option } from './lib/site.mjs';
import { readSitemap } from './lib/sitemap.mjs';
import { languageOf } from './lib/words.mjs';

export const QUIET_DAYS = 7;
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

/** A state value that records a post: "2026-12-10 posted", or a bare date (written before 1.4.0). */
const isPost = (v) => !v.endsWith(' skipped');

/** Pages recorded as posted today. */
export const postedToday = (state, today) => Object.values(state).filter((v) => isPost(v) && v.slice(0, 10) === today).length;

/** New pages that may still go out today: the daily cap minus the pages posted today. */
export const todaysShare = (pending, state, today, max = DAILY_MAX) =>
  pending.slice(0, Math.max(0, max - postedToday(state, today)));

/**
 * A run has work when a new page may go out today, or when no page was posted in the last QUIET_DAYS days and an older
 * page is left to post (`unposted`: pages in the prefix not in the state file).
 */
export function isDue(share, state, today, unposted = 1) {
  if (share.length) return true;
  const last = Object.values(state).filter(isPost).map((v) => v.slice(0, 10)).sort().at(-1);
  return unposted > 0 && (!last || (Date.parse(today) - Date.parse(last)) / 86400000 >= QUIET_DAYS);
}

async function main(argv) {
  const site = loadSite(argv);
  const social = site.social;
  const flags = ['--site', '--sitemap'];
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
    if (!url || !RESULTS.includes(result)) throw new Error('usage: social.mjs record <url> posted|skipped');
    if (!url.startsWith(site.origin)) throw new Error(`${url} is not on ${site.host}`);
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
  const where = { origin: site.origin, languages: site.languages, prefix: social.prefix || '' };
  const pending = pendingPages(pages, { seen: readJson(seenFile, { pages: [] }), state, ...where });
  const max = dailyMax(social);
  const share = todaysShare(pending, state, today, max);
  const later = pending.length - share.length;

  if (cmd === 'pending') {
    if (argv.includes('--json')) console.log(JSON.stringify({ business: social.business, dailyMax: max, postedToday: postedToday(state, today), pages: share }, null, 1));
    else console.log(share.length ? share.map((p) => `${p.url}\t${p.lastmod || ''}`).join('\n') : 'social: no new page to post today');
    if (later) console.error(`social: ${later} more new page(s) wait for the next days (at most ${max} a day)`);
    return 0;
  }
  if (cmd === 'due') {
    const unposted = [...pages.keys()].filter((url) => !state[url] && inPrefix(url, where)).length;
    const due = isDue(share, state, today, unposted);
    console.log(`social: ${share.length} new page(s) to post today; ${due ? 'a run has work' : 'nothing new today, and a page was posted in the last 7 days or none is left'}`);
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
