#!/usr/bin/env node
/**
 * Which pages to ask Google to index, every day. Google has no API for "request indexing" on normal pages, so a person
 * (or the daily automation's agent, kit/REQUEST.md) presses the button in Search Console; this script decides which pages.
 *
 *   node seo/kit/index-push.mjs inspect [--minutes 45] [--concurrency 8]   the only command that calls Google
 *   node seo/kit/index-push.mjs pick [--max 10]                            no Google calls: picks from the saved state and
 *                                                                          reads the live pages, to leave out noindex ones
 *   node seo/kit/index-push.mjs record <url> requested|quota|failed|indexed
 *   node seo/kit/index-push.mjs status                                     counts only
 *   options: --site <site.json>
 *
 * site.json: gsc.property, gsc.keyFile as for the rest of the kit; gsc.folders (optional) = URL-prefix properties
 * (["https://socialk.it/en/", …]) a page is inspected, and asked for, under its longest matching folder (each
 * property has its own daily allowance: Google lets 2,000 inspections a day and 600 a minute per property);
 * gsc.inspectPerDay (default 400) = inspections per property per DAY (the ones already saved for today are taken off).
 * One inspection takes about 7 seconds, so `inspect` runs all properties at once with `--concurrency` calls in flight
 * per property and stops starting calls after `--minutes`. When a page's property has no budget left or is stopped (quota, 5 failures, 403), the page goes to the next containing
 * property (the next folder, then the domain's), within that one's own budget. A folder property the key cannot read
 * (403) is said once and its pages go the same way. `record` only takes addresses in today's request.json (written by `pick`).
 *
 * gsc.first (optional) = paths asked for before every other page, in the order written (["/tools/convert", "/pricing"]);
 * a page of the list that is on Google, waits after a request or left the sitemap is passed over.
 *
 * State, <work>/index-state.json: { "<url>": { checked, verdict, coverage, property, requested, result } }, dates as
 * 2026-11-27, verdict as Google gives it (PASS = on Google), result requested|quota|failed.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, home, loadSite, option } from './lib/site.mjs';
import { SCOPES, token } from './lib/google.mjs';
import { readSitemap } from './lib/sitemap.mjs';
import { languageOf } from './lib/words.mjs';
import { indexable, leftOutLine } from './lib/noindex.mjs';
import { refusal } from './indexnow.mjs';

const INSPECT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const RECHECK_INDEXED_DAYS = 30;
const REREQUEST_DAYS = 14;
const SAVE_EVERY = 10;
const TIMEOUT_MS = 60_000;
const ERRORS_IN_A_ROW = 5;
const RESULTS = ['requested', 'quota', 'failed', 'indexed'];
/** Google's coverage text of a page it saw as noindex: "Excluded by ‘noindex’ tag". */
const NOINDEX_COVERAGE = /excluded by\s+[‘’'"]?noindex[‘’'"]?\s+tag/i;

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** The property a page is inspected and asked for under: the longest gsc.folders prefix it starts with, else the domain's. */
export function propertyFor(url, { folders = [], domain, skip = new Set() }) {
  const hit = folders.filter((f) => !skip.has(f) && url.startsWith(f)).sort((a, b) => b.length - a.length)[0];
  return hit || domain;
}

/** Every property a page may be inspected under, best first: the folders it starts with (longest first), then the domain's. */
export const propertiesFor = (url, { folders = [], domain }) => [...folders.filter((f) => url.startsWith(f)).sort((a, b) => b.length - a.length), domain];

/** The domain property of a site: gsc.property, else sc-domain:<host>. */
export const domainProperty = (site) => site.gsc.property || `sc-domain:${site.host}`;

const byLastmodDesc = (a, b) => (b.lastmod || '').localeCompare(a.lastmod || '');

/**
 * Pages to inspect, in order: those whose 14-day wait after a request has ended (not on Google and not looked at since the wait ended, requested longest ago
 * first), then never checked (newest sitemap date first), then not indexed ones checked longest ago, then indexed ones
 * checked more than 30 days ago (longest ago first). Pages checked today wait for tomorrow, and indexed ones checked in
 * the last 30 days are left alone. `pages` = [{ url, lastmod }], `state` as in the header.
 */
export function inspectionOrder(pages, state, today) {
  const waitEnded = [];
  const never = [];
  const notIndexed = [];
  const indexed = [];
  for (const p of pages) {
    const s = state[p.url];
    if (!s?.checked) never.push(p);
    else if (s.checked === today) continue;
    else if (s.verdict !== 'PASS') (s.result === 'requested' && daysBetween(s.requested, today) >= REREQUEST_DAYS && daysBetween(s.requested, s.checked) < REREQUEST_DAYS ? waitEnded : notIndexed).push(p);
    else if (daysBetween(s.checked, today) > RECHECK_INDEXED_DAYS) indexed.push(p);
  }
  const oldest = (a, b) => state[a.url].checked.localeCompare(state[b.url].checked);
  const askedFirst = (a, b) => state[a.url].requested.localeCompare(state[b.url].requested);
  return [...waitEnded.sort(askedFirst), ...never.sort(byLastmodDesc), ...notIndexed.sort(oldest), ...indexed.sort(oldest)];
}

/** Whether an earlier request keeps this page out of today's picks: 14 days after a request, one day after a quota or failure. */
const waiting = (s, today) => Boolean(s.requested) && (s.result === 'requested' ? daysBetween(s.requested, today) < REREQUEST_DAYS : s.requested === today);

async function* all(items) {
  yield* items;
}

/**
 * Up to `max` pages to ask Google to index: last result not "on Google" (verdict not PASS), not requested in the last
 * 14 days, not noindex by the saved coverage: first the pages of `first` (site.json gsc.first) in its order, then the
 * others from the language versions in turn (main language first, then site.json languages in order), newest sitemap
 * date first within each. `read` (async generator: a language's pages ->
 * the ones to offer) is asked for a page only when its turn comes; `left.noindex` counts the pages the saved coverage
 * leaves out. Returns [{ url, property, coverage }].
 */
export async function pickRequests(pages, state, { languages = {}, max = 10, today, folders = [], domain, first = [], read = all, left = { noindex: 0 } }) {
  const place = new Map(first.map((path, i) => [path, i]));
  const ahead = [];
  const groups = new Map([['', []], ...Object.keys(languages).map((l) => [l, []])]);
  for (const p of pages) {
    const s = state[p.url];
    if (!s?.verdict || s.verdict === 'PASS' || waiting(s, today)) continue;
    if (NOINDEX_COVERAGE.test(s.coverage || '')) left.noindex += 1;
    else if (place.has(new URL(p.url).pathname)) ahead.push(p);
    else groups.get(languageOf(new URL(p.url).pathname, languages)).push(p);
  }
  const out = [];
  const take = (p) => out.push({ url: p.url, property: state[p.url].property || propertyFor(p.url, { folders, domain }), coverage: state[p.url].coverage || '' });
  const placeOf = (p) => place.get(new URL(p.url).pathname);
  if (max > 0 && ahead.length) {
    for await (const p of read(ahead.sort((a, b) => placeOf(a) - placeOf(b)))) {
      take(p);
      if (out.length >= max) return out;
    }
  }
  let queues = [...groups.values()].map((g) => read(g.sort(byLastmodDesc)));
  while (out.length < max && queues.length) {
    const more = [];
    for (const q of queues) {
      if (out.length >= max) break;
      const { value: p, done } = await q.next();
      if (done) continue;
      more.push(q);
      take(p);
    }
    queues = more;
  }
  return out;
}

/**
 * Sets what happened to a page today. "indexed" = Search Console showed it is already on Google: it counts as inspected
 * and on Google today. Returns the state (changed in place).
 */
export function recordResult(state, url, result, today) {
  if (!RESULTS.includes(result)) throw new Error(`result must be one of ${RESULTS.join(', ')}`);
  state[url] = result === 'indexed'
    ? { ...state[url], checked: today, verdict: 'PASS' }
    : { ...state[url], requested: today, result };
  return state;
}

/** `record` only takes an address that today's request.json (the list `pick` wrote; null when there is none) holds. */
export function assertInRequest(requests, url) {
  if (!requests) throw new Error('there is no request.json for today: run `pick` first (an address from another day is never recorded)');
  if (!requests.some((r) => r.url === url)) throw new Error(`${url} is not in today's request.json: record the exact address pick listed`);
}

/** Counts over the sitemap's pages: on Google, not on Google, never checked; and inspections done today per property. */
export function statusCounts(pages, state, { today, folders = [], domain }) {
  const c = { indexed: 0, notIndexed: 0, never: 0, inspectedToday: {} };
  for (const p of pages) {
    const s = state[p.url];
    if (!s?.verdict) c.never += 1;
    else if (s.verdict === 'PASS') c.indexed += 1;
    else c.notIndexed += 1;
    if (s?.checked === today) {
      const prop = s.property || propertyFor(p.url, { folders, domain });
      c.inspectedToday[prop] = (c.inspectedToday[prop] || 0) + 1;
    }
  }
  return c;
}

export function statusLine(c) {
  const today = Object.entries(c.inspectedToday).map(([p, n]) => `${p} ${n}`).join(', ') || 'none';
  return `Indexing: inspected today: ${today}; on Google ${c.indexed}, not on Google ${c.notIndexed}, never checked ${c.never}.`;
}

/**
 * Asks the URL Inspection API about the pages in `order`, updating `state`. A page goes to its longest matching property;
 * when that one has no budget left or is stopped, to the next containing property (the next folder, then the domain's).
 * Every property runs at the same time with up to `concurrency` calls in flight; `budgets[property]` = calls it may still make today (none given = no limit);
 * no new call starts once `now()` reaches `deadline`, and calls in flight finish. A 429 or quota error stops that
 * property; a 403 on a folder property is said once and its pages go to the domain property; a 403 on the domain
 * property stops it; a page is never inspected twice in a run; any other failure (an HTTP error, a timeout, a lost connection) skips the page, and 5 in a row stop
 * the property. `call(url, property)` -> { status, json }; a throw counts as a failure. Returns { used, stopped, timedOut }.
 */
export async function inspectPages(order, state, { folders = [], domain, budgets = {}, today, call, save = () => {}, log = console.log, concurrency = 4, now = Date.now, deadline = Infinity }) {
  const used = {};
  const stopped = {};
  const errors = {};
  const denied = new Set();
  const claimed = new Set();
  let sinceSave = 0;
  let timedOut = false;
  let claims = 0;

  const available = (property) => !stopped[property] && !denied.has(property) && (budgets[property] ?? Infinity) - (used[property] || 0) > 0;
  /** The property that inspects a page now: the first of its properties that can still make calls. */
  const ownerOf = (url) => propertiesFor(url, { folders, domain }).find(available);

  const round = async () => {
    const next = {};
    const claim = (property) => {
      let i = next[property] || 0;
      for (; i < order.length; i += 1) {
        const p = order[i];
        if (claimed.has(p.url) || ownerOf(p.url) !== property) continue;
        claimed.add(p.url);
        claims += 1;
        next[property] = i + 1;
        return p;
      }
      next[property] = i;
      return null;
    };
    const worker = async (property) => {
      for (;;) {
        if (stopped[property] || denied.has(property)) return;
        if (now() >= deadline) {
          timedOut = true;
          return;
        }
        if ((budgets[property] ?? Infinity) - (used[property] || 0) <= 0) return;
        const p = claim(property);
        if (!p) return;
        used[property] = (used[property] || 0) + 1;
        let res;
        try {
          res = await call(p.url, property);
        } catch (e) {
          res = { status: 0, json: { error: { message: e.message } } };
        }
        const { status, json } = res;
        const message = json?.error?.message || '';
        if (status === 429 || json?.error?.status === 'RESOURCE_EXHAUSTED') {
          if (!stopped[property]) log(`index-push: ${property}: Google's quota reached, no more inspections there this run`);
          stopped[property] = 'quota reached';
          claimed.delete(p.url); // not inspected: the next property may take it
          used[property] -= 1;
        } else if (status === 403 && property !== domain) {
          if (!denied.has(property)) log(`index-push: ${property}: no access (${message}); its pages go to ${domain}`);
          denied.add(property);
          claimed.delete(p.url);
          used[property] -= 1;
        } else if (status === 403) {
          if (!stopped[property]) log(`index-push: ${property}: no access (${message}); no more inspections there this run`);
          stopped[property] = 'no access';
        } else if (status !== 200) {
          errors[property] = (errors[property] || 0) + 1;
          log(`index-push: ${p.url}: ${status ? `HTTP ${status}` : 'no answer'} ${message}; skipped`);
          if (errors[property] >= ERRORS_IN_A_ROW) stopped[property] = `${ERRORS_IN_A_ROW} failures in a row`;
        } else {
          errors[property] = 0;
          const r = json.inspectionResult?.indexStatusResult || {};
          state[p.url] = { ...state[p.url], checked: today, verdict: r.verdict || 'UNKNOWN', coverage: r.coverageState || '', property };
          if (++sinceSave >= SAVE_EVERY) {
            save();
            sinceSave = 0;
          }
        }
      }
    };
    const properties = [...new Set([...folders, domain])].filter(available);
    await Promise.all(properties.flatMap((p) => Array.from({ length: concurrency }, () => worker(p))));
  };

  for (let before = -1; claims > before && !timedOut;) {
    before = claims;
    await round(); // another round gives pages to a property that could not take them before (overflow, a refused folder)
  }
  return { used, stopped, timedOut };
}

function readState(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

function writeState(file, state) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 1));
  renameSync(`${file}.tmp`, file);
}

async function sitemapPages(site) {
  const where = home(site.sitemap || `${site.origin}/sitemap.xml`);
  const exclude = site.indexnow.exclude || [];
  return [...(await readSitemap(where)).entries()]
    .filter(([u]) => !refusal(u, { host: site.host, exclude }))
    .map(([url, lastmod]) => ({ url, lastmod }));
}

const VALUE_FLAGS = ['--site', '--minutes', '--concurrency', '--max'];
const USAGE = 'usage: index-push.mjs inspect [--minutes 45] [--concurrency 8] | pick [--max 10] | record <url> requested|quota|failed|indexed | status';

/** A whole number option, 1 or more. */
function count(argv, name, fallback) {
  const n = Number(option(argv, name) ?? fallback);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a whole number, 1 or more`);
  return n;
}

async function main(argv, env = process.env) {
  const [command, ...rest] = argv.filter((a, i) => !VALUE_FLAGS.includes(a) && !VALUE_FLAGS.includes(argv[i - 1]));
  if (!['inspect', 'pick', 'record', 'status'].includes(command)) throw new Error(USAGE);
  const site = loadSite(argv, env);
  const folders = site.gsc.folders || [];
  const domain = domainProperty(site);
  const statePath = join(site.work, 'index-state.json');
  const requestPath = join(site.work, day(), 'request.json');
  const state = readState(statePath);
  const today = day();

  if (command === 'record') {
    const [url, result] = rest;
    if (!url || !result) throw new Error(USAGE);
    assertInRequest(existsSync(requestPath) ? JSON.parse(readFileSync(requestPath, 'utf8')) : null, url);
    recordResult(state, url, result, today);
    writeState(statePath, state);
    console.log(`index-push: ${url} recorded as ${result} on ${today}`);
    return;
  }

  const pages = await sitemapPages(site);
  const counts = () => statusCounts(pages, state, { today, folders, domain });
  if (command === 'status') {
    console.log(statusLine(counts()));
    return;
  }

  if (command === 'pick') {
    const left = { noindex: 0, unread: 0 };
    const picks = await pickRequests(pages, state, {
      languages: site.languages, max: count(argv, '--max', 10), today, folders, domain, first: site.gsc.first, left,
      read: (queue) => indexable(queue, { left }),
    });
    mkdirSync(join(requestPath, '..'), { recursive: true });
    writeFileSync(requestPath, JSON.stringify(picks, null, 1));
    console.log(`Ask Google to index (${picks.length}), written to ${requestPath}:`);
    for (const p of picks) console.log(`- ${p.url}  [property: ${p.property}]  ${p.coverage}`);
    const passedOver = leftOutLine(left);
    if (passedOver) console.log(`index-push: ${passedOver}`);
    console.log(statusLine(counts()));
    return;
  }

  const minutes = count(argv, '--minutes', 45);
  const concurrency = count(argv, '--concurrency', 8);
  const keyFile = home(env.GSC_KEY_FILE || site.gsc.keyFile);
  if (!keyFile) throw new Error('no Search Console key: site.json gsc.keyFile or GSC_KEY_FILE');
  const call = async (inspectionUrl, siteUrl) => {
    const res = await fetch(INSPECT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await token(keyFile, SCOPES.searchConsole)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ inspectionUrl, siteUrl }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const save = () => writeState(statePath, state);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => { save(); process.exit(130); });
  const perDay = site.gsc.inspectPerDay || 400;
  const done = counts().inspectedToday;
  const budgets = Object.fromEntries([...folders, domain].map((p) => [p, Math.max(0, perDay - (done[p] || 0))]));
  const order = inspectionOrder(pages, state, today);
  let result;
  try {
    result = await inspectPages(order, state, { folders, domain, budgets, today, call, save, concurrency, deadline: Date.now() + minutes * 60_000 });
  } finally {
    save();
  }
  const stops = Object.entries(result.stopped).map(([p, why]) => `${p}: ${why}`);
  console.log(`index-push: inspect done${result.timedOut ? ` (stopped after ${minutes} minutes)` : ''}${stops.length ? `; stopped: ${stops.join(', ')}` : ''}`);
  console.log(statusLine(counts()));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`index-push: ${e.message}`);
    process.exitCode = 1;
  });
}
