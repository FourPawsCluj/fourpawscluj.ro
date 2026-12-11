#!/usr/bin/env node
/**
 * This week's numbers: Search Console clicks, impressions and position per page and keyword over the last 28 days
 * that have data (Search Console runs 3 days behind), and Bing's per keyword when site.json "bing" is set up.
 *
 * Usage: node seo/kit/pull.mjs [--site <site.json>] [--out <dir>]
 * Writes <out>/pull.json (default out: <work>/<today>/):
 *   { host, start, end, gsc: [{ page, query, clicks, impressions, ctr, position }], bing: [{ query, … }] | null }
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, home, loadSite, option } from './lib/site.mjs';
import { searchAnalytics } from './lib/gsc.mjs';
import { bingQueries } from './lib/bing.mjs';

/** The 28 days that end 3 days before `today`. */
export const window28 = (today = new Date()) => ({ start: day(-30, today), end: day(-3, today) });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const site = loadSite(argv);
  const out = home(option(argv, '--out') || join(site.work, day()));
  const { start, end } = window28();
  const rows = await searchAnalytics(site, { startDate: start, endDate: end, dimensions: ['page', 'query'] });
  const gsc = rows.map((r) => ({ page: r.keys[0], query: r.keys[1], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }));
  let bing = null;
  try {
    bing = await bingQueries(site);
  } catch (e) {
    console.error(`pull: Bing skipped: ${e.message}`);
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'pull.json'), JSON.stringify({ host: site.host, start, end, gsc, bing }, null, 1));
  const impressions = gsc.reduce((a, r) => a + r.impressions, 0);
  console.log(`pull: ${site.host} ${start} to ${end}: ${gsc.length} page+keyword rows, ${impressions} impressions` +
    `; Bing ${bing ? `${bing.length} keywords` : 'not set up'} -> ${join(out, 'pull.json')}`);
}
