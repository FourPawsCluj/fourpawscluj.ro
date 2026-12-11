#!/usr/bin/env node
/**
 * Checks the keyword map, seo/keywords.tsv (format: KEYWORDS.md): one page per keyword (per language, when site.json
 * "languages" names the other-language path prefixes), one main keyword per page,
 * every column filled the way the format says. With --gsc <pull.json> (pull.mjs) it also lists every mapped keyword
 * whose Search Console impressions go mostly to another page: two pages competing for one keyword.
 *
 * Usage: node seo/kit/keywords-check.mjs [--map seo/keywords.tsv] [--gsc <work>/<date>/pull.json] [--site <site.json>]
 * Exit: 0 the map holds; 1 it breaks a rule (each broken row is printed with its line number).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSite, option } from './lib/site.mjs';
import { readTsv } from './lib/tsv.mjs';
import { languageOf, normalize } from './lib/words.mjs';

export const COLUMNS = ['keyword', 'page', 'role', 'source', 'note'];

export { normalize };

/** The same words in any order compare equal. */
const wordSet = (k) => [...new Set(normalize(k).split(' '))].sort().join(' ');

/** { errors: [text], warnings: [text] } for the map's rows. */
export function checkMap({ columns, rows }, { languages = {} } = {}) {
  const errors = [];
  const missing = COLUMNS.filter((c) => !columns.includes(c));
  if (missing.length) return { errors: [`the header lacks ${missing.join(', ')} (it must be: ${COLUMNS.join(' | ')})`], warnings: [] };
  const byWords = new Map();
  const mains = new Map();
  for (const r of rows) {
    const at = `line ${r._line}`;
    if (!r.keyword) errors.push(`${at}: no keyword`);
    if (!r.page.startsWith('/')) errors.push(`${at}: page "${r.page}" must be a path starting with /`);
    if (!['main', 'also'].includes(r.role)) errors.push(`${at}: role "${r.role}" must be main or also`);
    if (!['gsc', 'business'].includes(r.source)) errors.push(`${at}: source "${r.source}" must be gsc or business`);
    if (r.keyword) {
      const k = `${languageOf(r.page, languages)}|${wordSet(r.keyword)}`;
      if (byWords.has(k)) {
        const first = byWords.get(k);
        errors.push(`${at}: "${r.keyword}" is the keyword of line ${first._line} ("${first.keyword}" → ${first.page}) again: one page per keyword`);
      } else byWords.set(k, r);
    }
    if (r.role === 'main') {
      if (mains.has(r.page)) errors.push(`${at}: ${r.page} has a second main keyword ("${r.keyword}"; line ${mains.get(r.page)._line} has "${mains.get(r.page).keyword}"): make one of them also`);
      else mains.set(r.page, r);
    }
  }
  return { errors, warnings: [] };
}

/**
 * Mapped keywords whose impressions go mostly to another page. `gscRows` are pull.mjs rows ({ query, page, impressions }),
 * pages as full addresses.
 */
export function competingPages({ rows }, gscRows, origin, languages = {}) {
  const out = [];
  const byQuery = new Map();
  for (const g of gscRows) {
    const k = `${languageOf(g.page.slice(origin.length) || '/', languages)}|${wordSet(g.query)}`;
    if (!byQuery.has(k)) byQuery.set(k, []);
    byQuery.get(k).push(g);
  }
  for (const r of rows) {
    const hits = byQuery.get(`${languageOf(r.page, languages)}|${wordSet(r.keyword || '')}`);
    if (!hits) continue;
    const perPage = new Map();
    for (const h of hits) perPage.set(h.page, (perPage.get(h.page) || 0) + h.impressions);
    const [top, topImpr] = [...perPage].sort((a, b) => b[1] - a[1])[0];
    const mapped = `${origin}${r.page}`;
    if (top !== mapped) {
      out.push(`line ${r._line}: "${r.keyword}" is mapped to ${r.page}, but Google shows ${top.replace(origin, '') || '/'} most ` +
        `(${topImpr} of ${hits.reduce((a, h) => a + h.impressions, 0)} impressions; the mapped page has ${perPage.get(mapped) || 0})`);
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const site = loadSite(argv);
  const file = option(argv, '--map') || join(site.dir, 'keywords.tsv');
  const map = readTsv(file);
  const { errors } = checkMap(map, { languages: site.languages });
  for (const e of errors) console.error(`keywords: ${e}`);
  if (option(argv, '--gsc')) {
    const pull = JSON.parse(readFileSync(option(argv, '--gsc'), 'utf8'));
    for (const w of competingPages(map, pull.gsc, site.origin, site.languages)) console.log(`keywords: competing: ${w}`);
  }
  console.log(`keywords: ${map.rows.length} keyword(s) in ${file}; ${errors.length ? `${errors.length} broken rule(s)` : 'the map holds'}`);
  process.exitCode = errors.length ? 1 : 0;
}
