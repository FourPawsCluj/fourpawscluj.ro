/**
 * Google Search Console, read only, with a service account key (sign-in in lib/google.mjs).
 * site.json "gsc": { "property": "sc-domain:example.com", "keyFile": "~/…/service_account.json" }; GSC_KEY_FILE
 * overrides the key file. The key stays outside every repo.
 */
import { home } from './site.mjs';
import { SCOPES, token } from './google.mjs';

/**
 * Search Analytics rows for a window, all pages of them: [{ keys: [...], clicks, impressions, ctr, position }].
 * `body` is the API's request body without startRow/rowLimit.
 */
export async function searchAnalytics(site, body, env = process.env) {
  const keyFile = home(env.GSC_KEY_FILE || site.gsc.keyFile);
  const property = site.gsc.property || `sc-domain:${site.host}`;
  if (!keyFile) throw new Error('no Search Console key: site.json gsc.keyFile or GSC_KEY_FILE');
  const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const rows = [];
  for (let startRow = 0; ; startRow += 25000) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await token(keyFile, SCOPES.searchConsole)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, rowLimit: 25000, startRow }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Search Console ${property}: HTTP ${res.status} ${await res.text()}`);
    const got = (await res.json()).rows || [];
    rows.push(...got);
    if (got.length < 25000) return rows;
  }
}
