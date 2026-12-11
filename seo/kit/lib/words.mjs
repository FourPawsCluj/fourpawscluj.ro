/** How keywords compare everywhere in the kit. */

/** Lower case, no accents, no punctuation, single spaces: "Factură  electronică!" and "factura electronica" match. */
export const normalize = (k) =>
  k.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The language version a page belongs to: the site.json "languages" prefix its path starts with ("/es/"), or "" for
 * the main language. A keyword is one keyword per language: "finsta" on /es/ and on /de/ are two.
 */
/** The language prefix a path is under; a language home page is listed with or without its slash (`/es/` or `/es`). */
export const languageOf = (path, languages = {}) =>
  Object.keys(languages).find((prefix) => path.startsWith(prefix) || path === prefix.replace(/\/$/, '')) ?? '';

/** Clicks, impressions and impression-weighted position of Search Console rows; position null when none. */
export function totals(rows) {
  const impressions = rows.reduce((a, r) => a + r.impressions, 0);
  const clicks = rows.reduce((a, r) => a + r.clicks, 0);
  const position = impressions ? Math.round((rows.reduce((a, r) => a + r.position * r.impressions, 0) / impressions) * 10) / 10 : null;
  return { impressions, clicks, position };
}
