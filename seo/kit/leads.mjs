#!/usr/bin/env node
/**
 * Leads from the site, read from Google Analytics (Data API), for the weekly report.
 *
 * site.json "ga": { "property": "512485537", "keyFile": "~/…/service_account.json", "events": ["sign_up"] }
 * keyFile defaults to gsc.keyFile; GA_KEY_FILE overrides. The service account must be a Viewer on the property and the
 * Analytics Data API must be on in the key's Google Cloud project. No "ga" in site.json: says so and exits 0.
 *
 * Events counted: every key event of the property, plus the names in ga.events (so an event that is not yet a key
 * event still shows). Each is credited to the first page of the visit (landingPage) and to where the visit came from
 * (sessionSource / sessionMedium).
 *
 * A site without Google Analytics that counts with GoatCounter (no cookies, no banner) names it instead:
 * site.json "goatcounter": { "code": "fourpawscluj", "events": ["whatsapp", "telefon"], "keyFile": "~/…/goatcounter.key" }
 * code is the account name (<code>.goatcounter.com); events are the starts of the click-event names that are leads (a click
 * counted with data-goatcounter-click="whatsapp/contact" is the event "whatsapp/contact", counted under "whatsapp"); keyFile
 * holds one GoatCounter API token (Settings, API, read statistics), outside every repo; GOATCOUNTER_KEY_FILE overrides it.
 * GOATCOUNTER_URL replaces https://<code>.goatcounter.com (a trial against a fake server). GoatCounter counts visitors per
 * event, not clicks. A missing or refused key is an error (exit 1), never a 0. A site names one counter; "goatcounter" wins.
 *
 * Usage: node seo/kit/leads.mjs [--days 7] [--json] [--site <site.json>]
 * Prints Markdown for the last N days up to yesterday; --json prints the same numbers as JSON for another program
 * (the Content Engine business page): { days, events, totals: { event: n }, byPage: { page: { event: n } },
 * bySource: { "source / medium": { event: n } } }, or { ga: null } when the site has no Analytics set up. A GoatCounter
 * site prints the same shape (bySource empty, byPage keyed by the rest of the event name) plus "counter": "goatcounter".
 * Exit 1 with the API's message on any API error.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { home, loadSite, option } from './lib/site.mjs';
import { SCOPES, token } from './lib/google.mjs';

const TOP = 25;

/** Report rows [[dimension values…, eventName, count]] to Map(label -> { event: count }) over `keyCount` leading dimensions. */
export function pivot(rows, keyCount) {
  const out = new Map();
  for (const r of rows) {
    const label = r.slice(0, keyCount).join(' / ');
    const event = r[keyCount];
    const entry = out.get(label) || {};
    entry[event] = (entry[event] || 0) + r[keyCount + 1];
    out.set(label, entry);
  }
  return out;
}

const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

/** One Markdown table: a row per label, a column per event, biggest sum first, top 25; a "none" row when empty. */
export function table(title, heading, events, pivoted) {
  const rows = [...pivoted.entries()].sort((a, b) => sum(b[1]) - sum(a[1]) || a[0].localeCompare(b[0])).slice(0, TOP);
  const cell = (v) => String(v).replace(/\|/g, '\\|');
  const lines = [`### ${title}`, '', `| ${heading} | ${events.join(' | ')} |`, `|${' --- |'.repeat(events.length + 1)}`];
  for (const [label, counts] of rows) lines.push(`| ${cell(label || '(not set)')} | ${events.map((e) => counts[e] || 0).join(' | ')} |`);
  if (!rows.length) lines.push(`| none | ${events.map(() => 0).join(' | ')} |`);
  return lines.join('\n');
}

/** The Data API's runReport; throws with the API's message (and the usual causes of a 403). */
async function runReport(ga, keyFile, body, fetchImpl) {
  const res = await fetchImpl(`https://analyticsdata.googleapis.com/v1beta/properties/${ga.property}:runReport`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token(keyFile, SCOPES.analytics, fetchImpl)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) {
    const hint = res.status === 403
      ? ' (403: the key is not a Viewer on the Analytics property, or the Analytics Data API is off in the key\'s Google Cloud project)'
      : '';
    throw new Error(`Analytics property ${ga.property}: HTTP ${res.status} ${text}${hint}`);
  }
  return JSON.parse(text).rows || [];
}

/** The numbers of the report: { days, events, totals, byPage, bySource } (the last three are plain objects). */
export async function leadsData(site, { days = 7, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const ga = site.ga;
  const keyFile = home(env.GA_KEY_FILE || ga.keyFile || env.GSC_KEY_FILE || site.gsc.keyFile);
  if (!keyFile) throw new Error('no Analytics key: site.json ga.keyFile or gsc.keyFile, or GA_KEY_FILE');
  const dateRanges = [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }];

  const keyRows = await runReport(ga, keyFile, {
    dateRanges,
    dimensions: [{ name: 'eventName' }],
    metrics: [{ name: 'keyEvents' }],
    metricFilter: { filter: { fieldName: 'keyEvents', numericFilter: { operation: 'GREATER_THAN', value: { int64Value: '0' } } } },
    limit: 1000,
  }, fetchImpl);
  const events = [...new Set([...keyRows.map((r) => r.dimensionValues[0].value), ...(ga.events || [])])].sort();

  const report = async (dimensions) => {
    if (!events.length) return new Map();
    const rows = await runReport(ga, keyFile, {
      dateRanges,
      dimensions: [...dimensions, 'eventName'].map((name) => ({ name })),
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: events } } },
      limit: 100000,
    }, fetchImpl);
    return pivot(rows.map((r) => [...r.dimensionValues.map((d) => d.value), Number(r.metricValues[0].value)]), dimensions.length);
  };

  const byEvent = await report([]);
  const byPage = await report(['landingPage']);
  const bySource = await report(['sessionSource', 'sessionMedium']);
  return { days, events, totals: byEvent.get('') || {}, byPage, bySource };
}

/** One page of GoatCounter's hit list (GET /api/v0/stats/hits, Bearer key, at most 100 paths a page; the next page leaves out the path ids already read). */
async function goatPage(base, key, start, end, seen, fetchImpl) {
  const url = new URL(`${base}/api/v0/stats/hits`);
  url.searchParams.set('start', start);
  url.searchParams.set('end', end);
  url.searchParams.set('limit', '100');
  for (const id of seen) url.searchParams.append('exclude_paths', id);
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`GoatCounter answered ${res.status}${res.status === 401 || res.status === 403 ? ': the key is not accepted' : ''}`);
  return res.json();
}

/** The GoatCounter numbers: { days, events, totals, byPage, bySource } like leadsData (the visitors of each event whose name starts with one of goatcounter.events). */
export async function goatData(site, { days = 7, env = process.env, fetchImpl = globalThis.fetch, now = new Date() } = {}) {
  const g = site.goatcounter;
  const events = (g.events || []).filter((e) => typeof e === 'string' && e);
  if (!events.length) throw new Error('site.json goatcounter.events names no events: the site\'s lead clicks are not chosen');
  const keyFile = home(env.GOATCOUNTER_KEY_FILE || g.keyFile);
  let key = '';
  try { key = readFileSync(keyFile || '', 'utf8').trim(); } catch { /* said below */ }
  if (!key) throw new Error(`no GoatCounter key: save the token in ${keyFile || 'site.json goatcounter.keyFile (or GOATCOUNTER_KEY_FILE)'} (GoatCounter: Settings, API, Create new token, read statistics)`);
  const base = (env.GOATCOUNTER_URL || `https://${g.code}.goatcounter.com`).replace(/\/+$/, '');
  const dayStart = (n) => `${new Date(now.getTime() - n * 86400000).toISOString().slice(0, 10)}T00:00:00Z`;
  const [start, end] = [dayStart(days), dayStart(0)];
  const totals = Object.fromEntries(events.map((e) => [e, 0]));
  const byPage = new Map();
  const seen = [];
  for (let page = 0; page < 20; page += 1) {
    const body = await goatPage(base, key, start, end, seen, fetchImpl);
    const hits = Array.isArray(body.hits) ? body.hits : [];
    for (const h of hits) {
      if (h.path_id !== undefined && h.path_id !== null) seen.push(String(h.path_id));
      const name = typeof h.path === 'string' ? h.path.replace(/^\//, '') : '';
      const event = events.find((e) => name.startsWith(e));
      if (h.event !== true || !event) continue;
      const n = Number(h.count) || 0;
      totals[event] += n;
      const label = `/${name.slice(event.length).replace(/^\//, '')}`;
      const entry = byPage.get(label) || {};
      entry[event] = (entry[event] || 0) + n;
      byPage.set(label, entry);
    }
    if (body.more !== true || !hits.length) break;
  }
  return { days, events, totals, byPage, bySource: new Map() };
}

/** The GoatCounter numbers as Markdown for the weekly report. */
export async function goatReport(site, opts = {}) {
  const { days, events, totals, byPage } = await goatData(site, opts);
  return [
    `## Leads from the site, last ${days} days to yesterday (GoatCounter)`,
    '',
    `### Totals\n\n${['| event | visitors |', '| --- | --- |', ...events.map((e) => `| ${e} | ${totals[e] || 0} |`)].join('\n')}`,
    '',
    table('By the page the click was on', 'page', events, byPage),
    '',
    'GoatCounter counts visitors per event, not clicks; no cookies are used, so nobody is left out.',
  ].join('\n');
}

/** The data with the Maps as plain objects, ready for JSON.stringify. */
export const asJson = ({ days, events, totals, byPage, bySource }) =>
  ({ days, events, totals, byPage: Object.fromEntries(byPage), bySource: Object.fromEntries(bySource) });

/** Everything the report says, as Markdown. */
export async function leadsReport(site, opts = {}) {
  const { days, events, totals: counts, byPage, bySource } = await leadsData(site, opts);
  const totalsTable = ['| event | events |', '| --- | --- |', ...(events.length ? events.map((e) => `| ${e} | ${counts[e] || 0} |`) : ['| none | 0 |'])].join('\n');
  return [
    `## Leads from the site, last ${days} days to yesterday (Google Analytics)`,
    '',
    `### Totals\n\n${totalsTable}`,
    '',
    table('By first page of the visit', 'landing page', events, byPage),
    '',
    table('By where the visit came from', 'source / medium', events, bySource),
    '',
    'These numbers count only visitors who accepted cookies.',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const site = loadSite(argv);
  const json = argv.includes('--json');
  if (site.goatcounter?.code) {
    const days = Number(option(argv, '--days') || 7);
    if (!Number.isInteger(days) || days < 1) {
      console.error('leads: --days must be a whole number of days, 1 or more');
      process.exit(2);
    }
    try {
      console.log(json ? JSON.stringify({ ...asJson(await goatData(site, { days })), counter: 'goatcounter' }, null, 1) : await goatReport(site, { days }));
    } catch (e) {
      console.error(`leads: ${e.message}`);
      process.exit(1);
    }
  } else if (!site.ga?.property) {
    console.log(json ? JSON.stringify({ ga: null }) : 'Analytics: not set up for this site (site.json has no "ga.property").');
  } else {
    const days = Number(option(argv, '--days') || 7);
    if (!Number.isInteger(days) || days < 1) {
      console.error('leads: --days must be a whole number of days, 1 or more');
      process.exit(2);
    }
    try {
      console.log(json ? JSON.stringify(asJson(await leadsData(site, { days })), null, 1) : await leadsReport(site, { days }));
    } catch (e) {
      console.error(`leads: ${e.message}`);
      process.exit(1);
    }
  }
}
