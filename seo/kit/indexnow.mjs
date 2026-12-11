#!/usr/bin/env node
/**
 * Tells IndexNow (Bing, Yandex, Seznam, Yep and the other engines that share it; not Google) which pages of the site
 * were added, changed or removed since IndexNow last accepted a notice. Rules from indexnow.org (checked 2026-11-25):
 * send added, updated and deleted pages; skip cosmetic changes; never resend unchanged pages; never send changes made
 * before IndexNow was set up; one endpoint (it shares with every engine); at most 10,000 addresses a request; every
 * address on the host; the key at https://<host>/<key>.txt; 200 and 202 are accepted, 429 means slow down.
 *
 * How it knows what changed: a state file holds how every sitemap page read when IndexNow last accepted. Each run
 * reads the sitemap again and compares, by site.json "indexnow.compare":
 *   "text"    (default) each page's title, description and main text (lib/page-text.mjs); for sites of up to a few
 *             thousand pages, because every page is fetched.
 *   "lastmod" the sitemap's <lastmod> only; for big sites whose sitemap dates are true.
 * It sends the new, changed and gone pages. When every request is accepted it writes the new state; when one is
 * refused it records only the requests that went through and exits 1, so the next run sends the rest again. The first
 * run (no state file) records the state and sends nothing. A page that could not be read keeps its old reading and is
 * not sent (on the first run or --record a page never read is noted as unread and is no news when it reads later;
 * a new page that does not read is left out, and goes out as new once it reads). When more than half the pages
 * cannot be read (the site down, or blocking the reader), it reads again up to 3 times, 20 s apart, then sends and
 * records nothing. Pages under an excluded path
 * are left out of the reading and of the record alike.
 *
 * In text mode it first waits, up to 3 minutes, for the home page to answer 200, so it can run right after a release.
 * A key IndexNow has not accepted before (no `acceptedKey` in the state yet) is often refused with 403 for a few
 * minutes after its file goes live: then the request is sent again, up to 4 tries, 2 minutes apart.
 *
 * Usage (from the site's repo):
 *   node seo/kit/indexnow.mjs                  # send what changed, then record it (the release hook)
 *   node seo/kit/indexnow.mjs --dry-run        # list what would be sent; send nothing, write nothing
 *   node seo/kit/indexnow.mjs --record         # record how the site reads now; send nothing
 *   node seo/kit/indexnow.mjs --all            # send every page, and the gone ones, once (after a move or redesign)
 *   node seo/kit/indexnow.mjs <address> …      # send these addresses; the state is not touched
 * Options: --site <site.json> --state <file> --sitemap <address|file|folder> --force (send even when more than half
 * of the recorded pages left the sitemap, which is otherwise refused as a broken sitemap).
 * Exit: 0 sent or nothing to send; 1 not accepted, unreadable sitemap or key file not live; 2 a wrong command line or
 * an address that may not be sent.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { home, loadSite, option } from './lib/site.mjs';
import { mapLimit, readSitemap } from './lib/sitemap.mjs';
import { pageFingerprint } from './lib/page-text.mjs';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
export const MAX_URLS = 10000;
const FLAGS = new Set(['--dry-run', '--record', '--all', '--force']);
const VALUE_FLAGS = new Set(['--site', '--state', '--sitemap']);

/** Whether an address may be sent: on the host and outside every excluded path. Returns the reason when not. */
export function refusal(url, { host, exclude = [] }) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'not an address';
  }
  if (u.host !== host) return `not on ${host}`;
  const hit = exclude.find((prefix) => u.pathname.startsWith(prefix));
  return hit ? `under ${hit}, which site.json excludes` : null;
}

/** Whether a <lastmod> moved later. Gaining a date counts, losing one does not; dates that do not parse compare as text. */
export function isNewer(now, before) {
  if (!now) return false;
  if (!before) return true;
  const a = Date.parse(now);
  const b = Date.parse(before);
  return Number.isNaN(a) || Number.isNaN(b) ? now !== before : a > b;
}

/**
 * What to send and what to record. `before` and `now` map address -> reading (null: could not be read this time).
 * Returns { added, changed, removed, next } where next is the state to write once IndexNow accepts.
 */
export function compare(before, now, mode = 'text', { recording = false } = {}) {
  const added = [];
  const changed = [];
  const removed = [];
  const next = {};
  for (const [url, reading] of Object.entries(now)) {
    if (reading === null) {
      // Known: keep its reading. Unknown: a recording run notes it as unread (it is no news when it reads later);
      // a sending run leaves it out, so it goes out as new once it reads.
      if (url in before) next[url] = before[url];
      else if (recording) next[url] = null;
      continue;
    }
    next[url] = reading;
    if (before[url] === null) continue; // listed before but never read: recorded now, not news
    if (!(url in before)) added.push(url);
    else if (mode === 'lastmod' ? isNewer(reading, before[url]) : reading !== before[url]) changed.push(url);
  }
  for (const url of Object.keys(before)) if (!(url in now)) removed.push(url);
  return { added, changed, removed, next };
}

export const inBatches = (items, size = MAX_URLS) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** The recorded pages, without those the settings now exclude (they are not the site's to send). */
function readState(path, keep) {
  if (!existsSync(path)) return null;
  const pages = JSON.parse(readFileSync(path, 'utf8')).pages;
  return Object.fromEntries(Object.entries(pages).filter(([u]) => keep(u)));
}

/** The state after only the `accepted` addresses went through: theirs updated, the rest as before. */
export function partialState(before, next, accepted) {
  const out = { ...before };
  for (const u of accepted) {
    if (u in next) out[u] = next[u];
    else delete out[u];
  }
  return out;
}

/** The key IndexNow last accepted a notice with (null before the first accepted notice). */
function readAcceptedKey(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).acceptedKey ?? null;
  } catch {
    return null;
  }
}

function writeState(path, pages, now, acceptedKey = readAcceptedKey(path)) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify({ recordedAt: now.toISOString(), acceptedKey, pages }));
  renameSync(`${path}.tmp`, path);
}

/** How every sitemap page reads now: address -> fingerprint or lastmod; null where a page could not be read. */
async function readSite({ sitemap, mode, host, exclude, fetchImpl }) {
  const urls = [...(await readSitemap(sitemap, { fetchImpl })).entries()].filter(([u]) => !refusal(u, { host, exclude }));
  // A page listed without a date reads '' (not null, which means "could not be read").
  if (mode === 'lastmod') return Object.fromEntries(urls.map(([u, lastmod]) => [u, lastmod ?? '']));
  const read = async ([url]) => {
    // A query string of its own gets past a CDN's cached copy.
    const busted = `${url}${url.includes('?') ? '&' : '?'}indexnow=${Date.now()}`;
    const res = await fetchImpl(busted, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    return [url, res?.ok ? pageFingerprint(await res.text()) : null];
  };
  return Object.fromEntries(await mapLimit(urls, 6, read));
}

/** Sends the addresses in requests of 10,000; returns { ok, accepted } (the addresses of the requests taken). */
/** Whether the home page answers 200 within INDEXNOW_WAIT_MS (default 3 minutes), asking every 5 s past any cache. */
async function siteAnswers(origin, { fetchImpl, env, log }) {
  const until = Date.now() + Number(env.INDEXNOW_WAIT_MS ?? 180_000);
  const step = Number(env.INDEXNOW_WAIT_STEP_MS ?? 5000);
  for (let said = false; ; said = true) {
    const res = await fetchImpl(`${origin}/?indexnow=${Date.now()}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.status === 200) return true;
    if (Date.now() + step > until) return false;
    if (!said) log(`indexnow: ${origin}/ answers ${res ? res.status : 'nothing'}; waiting for it (up to ${(until - Date.now()) / 1000 | 0} s)`);
    await new Promise((r) => setTimeout(r, step));
  }
}

// A key IndexNow has never accepted is refused (403) for a few minutes after its file goes live (seen on northdan.com,
// 2026-11-26: 403 a minute after the release, 200 three minutes later). Only for such a key, a 403 is sent again.
const NEW_KEY_TRIES = 4;

async function send(urls, { host, key, endpoint, fetchImpl, log, error, newKey, keyWaitMs }) {
  const keyLocation = `https://${host}/${key}.txt`;
  const batches = inBatches(urls);
  const accepted = [];
  for (const [i, batch] of batches.entries()) {
    let res;
    for (let tries = 1; ; tries += 1) {
      try {
        res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ host, key, keyLocation, urlList: batch }),
          signal: AbortSignal.timeout(120_000),
        });
      } catch (e) {
        error(`indexnow: request ${i + 1} of ${batches.length} could not reach ${endpoint}: ${e.message}`);
        return { ok: false, accepted };
      }
      if (res.status !== 403 || !newKey || accepted.length || tries === NEW_KEY_TRIES) break;
      log(`indexnow: ${endpoint} answered 403 to a key it has not accepted before; sending again in ${keyWaitMs / 1000} s (try ${tries + 1} of ${NEW_KEY_TRIES})`);
      await new Promise((r) => setTimeout(r, keyWaitMs));
    }
    if (res.status !== 200 && res.status !== 202) {
      const wait = res.headers?.get?.('retry-after');
      error(`indexnow: request ${i + 1} of ${batches.length} (${batch.length} addresses): ${endpoint} answered ${res.status}` +
        (res.status === 429 ? `; too many notices, wait ${wait ? `${wait} s` : 'at least 10 minutes'}` : ''));
      return { ok: false, accepted };
    }
    accepted.push(...batch);
    log(`indexnow: request ${i + 1} of ${batches.length}: ${batch.length} address(es), answered ${res.status}`);
  }
  return { ok: true, accepted };
}

/** One run; returns the exit code. Everything outside comes in through the arguments, so tests run it whole. */
export async function run({ argv = [], env = {}, fetchImpl = globalThis.fetch, log = console.log, error = console.error, now = () => new Date() } = {}) {
  const urlsGiven = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (VALUE_FLAGS.has(argv[i])) i += 1;
    else if (argv[i].startsWith('--') && !FLAGS.has(argv[i])) {
      error(`indexnow: unknown option ${argv[i]}`);
      return 2;
    } else if (!argv[i].startsWith('--')) urlsGiven.push(argv[i]);
  }
  const site = loadSite(argv, env);
  const cfg = site.indexnow;
  const host = site.host;
  const key = env.INDEXNOW_KEY || cfg.key;
  const exclude = cfg.exclude || [];
  const mode = cfg.compare || 'text';
  const sitemap = home(option(argv, '--sitemap') || env.INDEXNOW_SITEMAP || cfg.sitemap || site.sitemap || `${site.origin}/sitemap.xml`);
  const statePath = home(option(argv, '--state') || env.INDEXNOW_STATE || cfg.state || join(site.work, 'indexnow-state.json'));
  const endpoint = env.INDEXNOW_ENDPOINT || ENDPOINT;
  const dryRun = argv.includes('--dry-run');
  if (!key) {
    error('indexnow: no key (site.json indexnow.key or INDEXNOW_KEY): nothing read, nothing sent.');
    return 1;
  }
  if (!['text', 'lastmod'].includes(mode)) {
    error(`indexnow: indexnow.compare must be "text" or "lastmod", not "${mode}"`);
    return 2;
  }

  let list;
  let next = null;
  let before = null;
  if (urlsGiven.length) {
    const refused = urlsGiven.map((u) => [u, refusal(u, { host, exclude })]).filter(([, r]) => r);
    for (const [u, r] of refused) error(`indexnow: refused ${u}: ${r}`);
    if (refused.length) return 2;
    list = [...new Set(urlsGiven)];
  } else {
    // Text mode reads the live pages: first wait (up to 3 minutes) until the home page answers 200, so a release that
    // has just switched containers is read as it now is.
    if (mode === 'text' && !(await siteAnswers(site.origin, { fetchImpl, env, log }))) {
      error(`indexnow: ${site.origin}/ did not answer 200 within ${Number(env.INDEXNOW_WAIT_MS ?? 180_000) / 1000} s: nothing read, nothing sent, nothing recorded.`);
      return 1;
    }
    // Right after a release the site can fail to answer for a moment: read it again, up to 3 times, before giving up.
    const wait = Number(env.INDEXNOW_RETRY_MS ?? 20_000);
    let reading;
    let pages;
    let unread;
    for (let attempt = 1; ; attempt += 1) {
      try {
        reading = await readSite({ sitemap, mode, host, exclude, fetchImpl });
        pages = Object.keys(reading).length;
        unread = Object.values(reading).filter((v) => v === null).length;
        if (unread <= pages / 2 || attempt === 4) break;
        log(`indexnow: ${unread} of ${pages} pages could not be read; reading again in ${wait / 1000} s`);
      } catch (e) {
        if (attempt === 4) {
          error(`indexnow: could not read the sitemap ${sitemap}: ${e.message}. Nothing sent, nothing recorded.`);
          return 1;
        }
        log(`indexnow: could not read the sitemap (${e.message}); reading again in ${wait / 1000} s`);
      }
      await new Promise((r) => setTimeout(r, wait));
    }
    log(`indexnow: ${pages} page(s) in the sitemap${unread ? `, ${unread} could not be read (kept as they were)` : ''}`);
    if (unread > pages / 2) {
      error(`indexnow: ${unread} of ${pages} pages could not be read (the site down, or blocking this reader): nothing sent, nothing recorded.`);
      return 1;
    }
    before = readState(statePath, (u) => !refusal(u, { host, exclude }));
    if (argv.includes('--record') || (before === null && !argv.includes('--all'))) {
      const why = before === null ? 'first run: ' : '';
      if (dryRun) log(`indexnow: ${why}--dry-run, nothing recorded.`);
      else {
        writeState(statePath, compare(before || {}, reading, mode, { recording: true }).next, now());
        log(`indexnow: ${why}recorded how ${pages} page(s) read now in ${statePath}; 0 sent.`);
      }
      return 0;
    }
    const diff = compare(before || {}, reading, mode);
    next = diff.next;
    if (argv.includes('--all')) list = [...Object.keys(reading).filter((u) => next[u] !== null), ...diff.removed];
    else {
      const known = Object.keys(before).length;
      log(`indexnow: ${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} gone`);
      if (known && diff.removed.length > known / 2 && !argv.includes('--force')) {
        error(`indexnow: ${diff.removed.length} of ${known} recorded pages left the sitemap: refused as a broken sitemap. ` +
          'Check it; if it is right, run again with --force.');
        return 1;
      }
      list = [...diff.added, ...diff.changed, ...diff.removed];
    }
  }

  if (!list.length) {
    if (!dryRun && next) writeState(statePath, next, now());
    log('indexnow: no page changed, nothing to send.');
    return 0;
  }
  for (const u of list.slice(0, 50)) log(`  ${u}`);
  if (list.length > 50) log(`  … and ${list.length - 50} more`);
  if (dryRun) {
    log(`indexnow: --dry-run: ${list.length} address(es) would be sent; nothing sent, nothing written.`);
    return 0;
  }

  if (cfg.checkKey !== false) {
    const keyUrl = `https://${host}/${key}.txt`;
    const probe = await fetchImpl(keyUrl, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const body = probe?.ok ? (await probe.text()).trim() : null;
    if (body !== key) {
      error(`indexnow: the key file ${keyUrl} is not live (${probe ? `HTTP ${probe.status}` : 'no answer'}${body !== null ? ', wrong content' : ''}). Nothing sent.`);
      return 1;
    }
  }
  const newKey = readAcceptedKey(statePath) !== key;
  const keyWaitMs = Number(env.INDEXNOW_KEY_WAIT_MS ?? 120_000);
  const { ok, accepted } = await send(list, { host, key, endpoint, fetchImpl, log, error, newKey, keyWaitMs });
  if (!ok) {
    if (next && accepted.length) writeState(statePath, partialState(before || {}, next, accepted), now(), key);
    if (next) error(`indexnow: not accepted: ${accepted.length} address(es) went through and are recorded; the next run sends the other ${list.length - accepted.length} again.`);
    return 1;
  }
  if (next) writeState(statePath, next, now(), key);
  log(`indexnow: sent ${list.length} address(es) to ${endpoint}${next ? '; recorded' : ''}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ argv: process.argv.slice(2), env: process.env })
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.error(`indexnow: ${e.message}`); process.exitCode = 1; });
}
