/**
 * The pages a sitemap lists: address -> <lastmod> (null when the entry has none). The sitemap is an address
 * (https://…), a file, or a folder of .xml files (dot files left out). A <sitemapindex> is followed one level when it is
 * an address or a file; in a folder its files are read anyway, so the index itself is skipped.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const unescapeXml = (v) =>
  v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** One sitemap file's text: { kind: 'urlset'|'index'|'other', entries: [[address, lastmod|null]], children: [address] } */
export function parseSitemap(xml) {
  const locs = (s) => [...s.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/g)].map((m) => unescapeXml(m[1].trim()));
  if (/<sitemapindex[\s>]/.test(xml)) return { kind: 'index', entries: [], children: locs(xml) };
  if (!/<urlset[\s>]/.test(xml)) return { kind: 'other', entries: [], children: [] };
  const entries = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const [loc] = locs(m[1]);
    if (!loc) continue;
    const lastmod = /<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/.exec(m[1]);
    entries.push([loc, lastmod ? lastmod[1] : null]);
  }
  return { kind: 'urlset', entries, children: [] };
}

async function readText(where, fetchImpl) {
  if (!/^https?:\/\//.test(where)) return readFileSync(where, 'utf8');
  const res = await fetchImpl(where, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${where} answered ${res.status}`);
  return res.text();
}

export async function readSitemap(where, { fetchImpl = globalThis.fetch } = {}) {
  const urls = new Map();
  const add = (parsed) => parsed.entries.forEach(([loc, lastmod]) => urls.set(loc, lastmod));
  const isDir = !/^https?:\/\//.test(where) && statSync(where).isDirectory();
  if (isDir) {
    for (const name of readdirSync(where).filter((n) => n.endsWith('.xml') && !n.startsWith('.')).sort()) {
      add(parseSitemap(readFileSync(join(where, name), 'utf8')));
    }
  } else {
    const top = parseSitemap(await readText(where, fetchImpl));
    add(top);
    for (const child of top.children) {
      const parsed = parseSitemap(await readText(child, fetchImpl));
      // An error page answered with 200 would otherwise read as a sitemap with no pages: every page in it "gone".
      if (parsed.kind !== 'urlset') throw new Error(`${child} is not a sitemap`);
      add(parsed);
    }
  }
  if (!urls.size) throw new Error(`${where} lists no page`);
  return urls;
}

/** Run an async fn over items, `limit` at a time, keeping their order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
