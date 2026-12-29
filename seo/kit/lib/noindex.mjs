/**
 * Whether a live page is noindex for Google, so it is never asked for (index-push.mjs pick) or posted (social.mjs): its
 * <meta name="robots"> or <meta name="googlebot"> says noindex or none, or its X-Robots-Tag header does.
 */
import { metaTags } from './page-text.mjs';

/** Pages read at the same time, and how long one may take. */
const AT_ONCE = 8;
const TIMEOUT_MS = 15_000;
/** Groups in a row with no page read after which reading stops: the site is down or refuses the reader. */
const UNREAD_GROUPS = 3;

const BLOCKS = new Set(['noindex', 'none']);
/** The words of a robots value; "max-image-preview: none" stays one word, so its "none" does not count. */
const words = (value) => String(value).toLowerCase().replace(/\s*:\s*/g, ':').split(/[\s,]+/);

/** An X-Robots-Tag value. A "name:" prefix holds for what follows it; only googlebot's (and no prefix) counts. */
function headerBlocks(header) {
  let bot = '';
  for (let part of String(header || '').toLowerCase().split(',')) {
    const prefix = /^\s*([a-z][\w-]*)\s*:/.exec(part);
    // These directives have a value after a colon: they name no bot.
    if (prefix && !/^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/.test(prefix[1])) {
      bot = prefix[1];
      part = part.slice(prefix[0].length);
    }
    if ((bot === '' || bot === 'googlebot') && words(part).some((w) => BLOCKS.has(w))) return true;
  }
  return false;
}

export function isNoindex(html, xRobotsTag = '') {
  if (headerBlocks(xRobotsTag)) return true;
  // A tag inside a comment, a script or <noscript> is not one Google obeys on the rendered page.
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  return metaTags(markup).some((a) => ['robots', 'googlebot'].includes(a.name?.toLowerCase()) && words(a.content ?? '').some((w) => BLOCKS.has(w)));
}

/** The live page: true = noindex, false = not, null = it could not be read (error, timeout, not 200). */
export async function readNoindex(url, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(url, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status !== 200) {
      await res.body?.cancel();
      return null;
    }
    return isNoindex(await res.text(), res.headers.get('x-robots-tag'));
  } catch {
    return null;
  }
}

/**
 * The pages of `pages` ([{ url }]) that are not noindex, in order, read in groups of 8 only as far as the caller takes
 * them. The ones passed over are counted into `left` = { noindex, unread }. After UNREAD_GROUPS groups in a row in which
 * no page could be read, nothing more is read by any call that shares `left` (which then has `stopped`).
 */
export async function* indexable(pages, { fetchImpl, left }) {
  for (let i = 0; i < pages.length && !left.stopped; i += AT_ONCE) {
    const group = pages.slice(i, i + AT_ONCE);
    const read = await Promise.all(group.map((p) => readNoindex(p.url, fetchImpl)));
    left.unreadGroups = read.every((r) => r === null) ? (left.unreadGroups || 0) + 1 : 0;
    if (left.unreadGroups >= UNREAD_GROUPS) left.stopped = true;
    for (const [j, noindex] of read.entries()) {
      if (noindex === false) yield group[j];
      else left[noindex ? 'noindex' : 'unread'] += 1;
    }
  }
}

/** The one line that says what was passed over and whether reading stopped, or '' when nothing was passed over. */
export const leftOutLine = ({ noindex, unread, stopped }) => (noindex || unread
  ? `left out: ${noindex} noindex, ${unread} could not be read (left out for today)${stopped
    ? `; stopped reading: no page could be read in ${UNREAD_GROUPS} groups in a row (the site is down or refuses the reader)` : ''}`
  : '');
