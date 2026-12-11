/**
 * Bing Webmaster Tools, read only: the keywords of the site with their clicks, impressions and average position.
 * Only when site.json "bing" names an API key file ({ "siteUrl": "https://example.com/", "apiKeyFile": "~/…" }); the
 * key comes from Bing Webmaster Tools, Settings, API access. Bing updates these numbers once a week.
 */
import { readFileSync } from 'node:fs';
import { home } from './site.mjs';

/** Bing's dates read "/Date(1316156400000-0700)/". */
const bingDate = (d) => new Date(Number(/\d+/.exec(d)[0]));

/** Keywords of the last `days` days: [{ query, clicks, impressions, position }], or null when Bing is not set up. */
export async function bingQueries(site, { days = 28, fetchImpl = globalThis.fetch } = {}) {
  const file = home(site.bing?.apiKeyFile);
  if (!file) return null;
  const apikey = readFileSync(file, 'utf8').trim();
  const siteUrl = site.bing.siteUrl || `${site.origin}/`;
  const url = `https://ssl.bing.com/webmaster/api.svc/json/GetQueryStats?siteUrl=${encodeURIComponent(siteUrl)}&apikey=${encodeURIComponent(apikey)}`;
  const res = await fetchImpl(url, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  if (!res.ok) throw new Error(`Bing Webmaster: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const since = Date.now() - days * 86400000;
  const byQuery = new Map();
  for (const r of (await res.json()).d || []) {
    if (bingDate(r.Date).getTime() < since) continue;
    const q = byQuery.get(r.Query) || { query: r.Query, clicks: 0, impressions: 0, weighted: 0 };
    q.clicks += r.Clicks;
    q.impressions += r.Impressions;
    q.weighted += r.AvgImpressionPosition * r.Impressions;
    byQuery.set(r.Query, q);
  }
  return [...byQuery.values()].map(({ weighted, ...q }) => ({ ...q, position: q.impressions ? Math.round((weighted / q.impressions) * 10) / 10 : null }));
}
