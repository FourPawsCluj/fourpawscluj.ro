#!/usr/bin/env node
/**
 * Google's live top 10 for a few keywords, through Apify's google-search-scraper, never past the site's budget.
 * Method: northdan.com docs/process-serp-rank1-apify.md (one pull per keyword set, mobile and desktop; related
 * searches come only on desktop; do not re-pull to chase a better picture).
 *
 * Budget: site.json "serp": { "budgetUsd": 2, "country": "us", "language": "en", "devices": ["desktop", "mobile"] }.
 * Every run carries Apify's own hard limit, maxTotalChargeUsd = $0.50 (the lowest Apify accepts), and a run starts
 * only while at least that much of the budget is left, so the budget is never passed.
 * Before each run the account's live limit is read too: no run starts on the last fifth of the month, kept for daily jobs.
 * What each run really cost (a few cents for a handful of keywords) is added to <work>/apify-spend.tsv. Add-ons that cost more (AI Mode,
 * ChatGPT, leads) are never asked for.
 *
 * Usage: node seo/kit/serp.mjs [--picks <work>/<date>/picks.json]   # the week's picks (the default), each language
 *                                                                  # version in its own market (site.json "languages")
 *        node seo/kit/serp.mjs --queries <file, one keyword a line> [--lang /es/] [--out <dir>] [--site <site.json>]
 *        node seo/kit/serp.mjs --spent        # what the site has spent so far
 * Writes <out>/serp-<device>.json, and serp-<device>-<language>.json per other language (default out: <work>/<today>/). APIFY_TOKEN comes from the environment or from
 * the file named by APIFY_ENV_FILE (default the content-engine env file); it is sent only as a header, never printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, home, loadSite, option } from './lib/site.mjs';
import { readTsv, writeTsv } from './lib/tsv.mjs';

const API = 'https://api.apify.com/v2';
const ACTOR = 'apify~google-search-scraper';
const SPEND_COLUMNS = ['date', 'run', 'device', 'queries', 'usd'];
/** How long a finished run takes to show its charges; a test sets SEO_KIT_SETTLE_MS=0. */
const SETTLE_MS = Number(process.env.SEO_KIT_SETTLE_MS ?? 5000);
const DEFAULT_ENV_FILE = '~/Documents/dev/content-engine/tools/env/content-brain.env';

export const spent = (file) => readTsv(file).rows.reduce((a, r) => a + Number(r.usd || 0), 0);

/** Apify's hard limit on one run: the lowest it accepts. */
export const RUN_LIMIT_USD = 0.5;

/** What a run of this job may still use of the account's month, read live: the last fifth is kept for the jobs that run every day. */
export const monthLeft = ({ limits, current }) => limits.maxMonthlyUsageUsd * 0.8 - current.monthlyUsageUsd;

/** Whether one more run fits the budget, whatever it ends up costing. */
export const runFits = (budgetUsd, alreadySpent) => budgetUsd - alreadySpent >= RUN_LIMIT_USD;

/**
 * What a finished run was charged: each charged event times its price on this account (the run's own pricingInfo).
 * usageTotalUsd (platform usage, which the actor's owner pays on a pay-per-event actor) is used only when
 * the run lists no charged events.
 */
export function runCost(run) {
  const events = run.pricingInfo?.pricingPerEvent?.actorChargeEvents;
  if (!events || !run.chargedEventCounts) return Number(run.usageTotalUsd ?? RUN_LIMIT_USD);
  return Object.entries(run.chargedEventCounts).reduce((a, [name, n]) => a + n * Number(events[name]?.eventPriceUsd ?? 0), 0);
}

function apifyToken(env) {
  if (env.APIFY_TOKEN) return env.APIFY_TOKEN;
  const file = home(env.APIFY_ENV_FILE || DEFAULT_ENV_FILE);
  const line = existsSync(file) && readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith('APIFY_TOKEN='));
  if (!line) throw new Error(`no APIFY_TOKEN (environment or ${file})`);
  return line.slice('APIFY_TOKEN='.length).trim().replace(/^["']|["']$/g, '');
}


async function call(fetchImpl, token, path, opts = {}) {
  const res = await fetchImpl(`${API}${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...opts.headers } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Apify ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/**
 * One run. It is written into the spend file at the limit the moment Apify accepts it, and corrected to what it cost
 * once it is read back, so a run whose status could not be read still counts against the budget.
 */
async function pull({ fetchImpl, token, queries, device, serp, cap, spendFile }) {
  const input = {
    queries: queries.join('\n'),
    countryCode: serp.country,
    languageCode: serp.language,
    resultsPerPage: 10,
    maxPagesPerQuery: 1,
    mobileResults: device === 'mobile',
    includeUnfilteredResults: false,
    saveHtml: false,
  };
  let run = (await call(fetchImpl, token, `/acts/${ACTOR}/runs?maxTotalChargeUsd=${cap}&timeout=600`, { method: 'POST', body: JSON.stringify(input) })).data;
  appendFileSync(spendFile, `${[day(), run.id, device, queries.length, cap.toFixed(4)].join('\t')}\n`);
  while (!['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(run.status)) {
    run = (await call(fetchImpl, token, `/actor-runs/${run.id}?waitForFinish=60`)).data;
  }
  // The finished run's charges are filled in a few seconds after it ends; read it again before counting the cost.
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  run = (await call(fetchImpl, token, `/actor-runs/${run.id}`)).data;
  const usd = runCost(run);
  const spend = readTsv(spendFile);
  for (const r of spend.rows) if (r.run === run.id) r.usd = usd.toFixed(4);
  writeTsv(spendFile, SPEND_COLUMNS, spend.rows);
  const items = run.status === 'SUCCEEDED' ? await call(fetchImpl, token, `/datasets/${run.defaultDatasetId}/items?format=json&clean=false`) : [];
  return { run, items, usd };
}

export async function main(argv, env, fetchImpl = globalThis.fetch) {
  const site = loadSite(argv, env);
  const spendFile = join(site.work, 'apify-spend.tsv');
  if (argv.includes('--spent')) {
    console.log(`serp: ${site.host} spent $${spent(spendFile).toFixed(3)} of $${site.serp.budgetUsd}`);
    return 0;
  }
  // Keyword groups, one per language market: from picks.json (each pick's "lang"), or one --queries file (--lang).
  const groups = new Map();
  const add = (lang, keyword) => {
    if (!groups.has(lang)) groups.set(lang, []);
    if (!groups.get(lang).includes(keyword)) groups.get(lang).push(keyword);
  };
  const out = home(option(argv, '--out') || join(site.work, day()));
  const picksFile = option(argv, '--picks') || (option(argv, '--queries') ? null : join(out, 'picks.json'));
  if (picksFile) {
    if (!existsSync(picksFile)) {
      console.error(`serp: no ${picksFile}: run pick.mjs first, or name a keyword file with --queries`);
      return 2;
    }
    for (const p of JSON.parse(readFileSync(picksFile, 'utf8'))) add(p.lang || '', p.keyword);
  } else {
    const lines = readFileSync(option(argv, '--queries'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const l of lines) add(option(argv, '--lang') || '', l);
  }
  if (!groups.size) {
    console.error('serp: no keyword to look up');
    return 2;
  }
  for (const lang of groups.keys()) {
    if (lang && !site.languages?.[lang]) {
      console.error(`serp: site.json "languages" has no market for ${lang} ({ "language": "es", "country": "es" })`);
      return 2;
    }
  }
  mkdirSync(out, { recursive: true });
  mkdirSync(site.work, { recursive: true });
  if (!existsSync(spendFile)) writeFileSync(spendFile, `${SPEND_COLUMNS.join('\t')}\n`);
  const token = apifyToken(env);
  let failed = 0;
  for (const [lang, queries] of groups) {
    const market = lang ? { ...site.serp, ...site.languages[lang] } : site.serp;
    const tag = lang.replace(/\//g, '');
    for (const device of site.serp.devices) {
      if (!runFits(site.serp.budgetUsd, spent(spendFile))) {
        console.error(`serp: $${spent(spendFile).toFixed(3)} of the $${site.serp.budgetUsd} budget is spent; one more run could cost up to $${RUN_LIMIT_USD}: no run started.`);
        return 1;
      }
      const month = (await call(fetchImpl, token, '/users/me/limits')).data;
      if (monthLeft(month) < RUN_LIMIT_USD) {
        console.error(`serp: Apify's month is used up for this job ($${month.current.monthlyUsageUsd.toFixed(2)} of $${month.limits.maxMonthlyUsageUsd}; the last fifth is for the daily jobs): no run started.`);
        return 1;
      }
      const { run, items, usd } = await pull({ fetchImpl, token, queries, device, serp: market, cap: RUN_LIMIT_USD, spendFile });
      if (run.status !== 'SUCCEEDED') {
        console.error(`serp: ${device} run ${run.id} ended ${run.status} (cost $${usd.toFixed(4)})`);
        failed += 1;
        continue;
      }
      const file = join(out, `serp-${device}${tag ? `-${tag}` : ''}.json`);
      writeFileSync(file, JSON.stringify(items));
      console.log(`serp: ${device} ${market.language}-${market.country}: ${items.length} result page(s) for ${queries.length} keyword(s) -> ${file} ($${usd.toFixed(4)}, Apify limit $${RUN_LIMIT_USD})`);
    }
  }
  console.log(`serp: ${site.host} has spent $${spent(spendFile).toFixed(3)} of $${site.serp.budgetUsd}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env)
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.error(`serp: ${e.message}`); process.exitCode = 1; });
}
