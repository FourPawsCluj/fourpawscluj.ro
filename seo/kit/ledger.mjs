#!/usr/bin/env node
/**
 * The record of every page change the loop published, and what it did 28 days later: seo/ledger.tsv in the site's repo.
 * Columns: date, keyword, page, change, commit, before_position, before_impressions, before_clicks, measured_on,
 * after_position, after_impressions, after_clicks. "before" is the 28 days that end 3 days before the change (Search
 * Console runs 3 days behind); "after" is the 28 days that start the day after it, measured once they have data
 * (31 days after the change). A position is Google's average for that keyword on that page; empty means no impression.
 *
 * Usage:
 *   node seo/kit/ledger.mjs add --keyword "<k>" --page /path/ --change "<what changed>" [--commit <sha>] [--date YYYY-MM-DD]
 *   node seo/kit/ledger.mjs measure      # fill every row whose 28 days after have data; print what moved
 *   node seo/kit/ledger.mjs show         # print the record
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { day, loadSite, option } from './lib/site.mjs';
import { readTsv, writeTsv } from './lib/tsv.mjs';
import { measure } from './lib/gsc.mjs';

export const COLUMNS = ['date', 'keyword', 'page', 'change', 'commit', 'before_position', 'before_impressions', 'before_clicks',
  'measured_on', 'after_position', 'after_impressions', 'after_clicks'];

const at = (date, days) => day(days, new Date(`${date}T00:00:00Z`));
export const beforeWindow = (date) => ({ start: at(date, -30), end: at(date, -3) });
export const afterWindow = (date) => ({ start: at(date, 1), end: at(date, 28) });
/** Rows whose 28 days after have data in Search Console by `today`. */
export const due = (rows, today) => rows.filter((r) => !r.measured_on && at(r.date, 31) <= today);

/** "7.4 → 3.1 (better by 4.3)" */
export function moved(r) {
  const b = r.before_position === '' ? null : Number(r.before_position);
  const a = r.after_position === '' ? null : Number(r.after_position);
  if (a === null) return `${b ?? 'not shown'} → not shown`;
  if (b === null) return `not shown → ${a}`;
  const d = Math.round((b - a) * 10) / 10;
  return `${b} → ${a} (${d > 0 ? `better by ${d}` : d < 0 ? `worse by ${-d}` : 'same'})`;
}

const fill = (r, prefix, m) => {
  r[`${prefix}_position`] = m.position ?? '';
  r[`${prefix}_impressions`] = m.impressions;
  r[`${prefix}_clicks`] = m.clicks;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...argv] = process.argv.slice(2);
  const site = loadSite(argv);
  const file = join(site.dir, 'ledger.tsv');
  const { rows } = existsSync(file) ? readTsv(file) : { rows: [] };
  if (command === 'add') {
    const keyword = option(argv, '--keyword');
    const page = option(argv, '--page');
    const change = option(argv, '--change');
    if (!keyword || !page?.startsWith('/') || !change) {
      console.error('ledger: add needs --keyword, --page /path/ and --change');
      process.exit(2);
    }
    const date = option(argv, '--date') || day();
    const r = { date, keyword, page, change, commit: option(argv, '--commit') || '' };
    fill(r, 'before', await measure(site, { keyword, page: `${site.origin}${page}`, ...beforeWindow(date) }));
    rows.push(r);
    writeTsv(file, COLUMNS, rows);
    console.log(`ledger: ${date} "${keyword}" on ${page}: position before ${r.before_position || 'not shown'}, ${r.before_impressions} impressions`);
  } else if (command === 'measure') {
    const list = due(rows, day());
    for (const r of list) {
      fill(r, 'after', await measure(site, { keyword: r.keyword, page: `${site.origin}${r.page}`, ...afterWindow(r.date) }));
      r.measured_on = day();
      console.log(`ledger: "${r.keyword}" on ${r.page} (changed ${r.date}): ${moved(r)}; impressions ${r.before_impressions} → ${r.after_impressions}, clicks ${r.before_clicks} → ${r.after_clicks}`);
    }
    if (list.length) writeTsv(file, COLUMNS, rows);
    const waiting = rows.filter((r) => !r.measured_on).length;
    console.log(`ledger: ${list.length} measured now; ${waiting} still inside their 28 days`);
  } else if (command === 'show') {
    for (const r of rows) console.log(`${r.date}  ${r.keyword}  ${r.page}  ${r.measured_on ? moved(r) : `before ${r.before_position || 'not shown'}, measured from ${at(r.date, 31)}`}`);
  } else {
    console.error('ledger: add | measure | show');
    process.exit(2);
  }
}
