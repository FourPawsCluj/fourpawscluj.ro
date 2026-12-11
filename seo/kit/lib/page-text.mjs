/**
 * What a search engine reads of a page: its title, description and the text of <main> (the whole <body> when the page
 * has no <main>). Scripts, styles, comments, tags and attributes are left out, so the asset names every build changes
 * drop out, and every email address reads as one word (Cloudflare hides addresses on some answers and not on others),
 * so two releases of an unchanged page read the same. IndexNow's rule: skip cosmetic or layout-only changes.
 */
import { createHash } from 'node:crypto';

/** The page's meta description, its attributes in any order and either quote, entities left as written. */
export function metaDescription(html) {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map((m) => [m[1].toLowerCase(), m[3]]));
    if (attrs.name?.toLowerCase() === 'description') return attrs.content ?? '';
  }
  return '';
}

export function pageFingerprint(html) {
  const pick = (re) => html.match(re)?.[1] ?? '';
  const body = pick(/<main[^>]*>([\s\S]*?)<\/main>/i) || pick(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const text = body
    .replace(/<(script|style|noscript|template|astro-island-template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // A tag ends at the first ">" outside quotes: class names such as [&>li]:border-b hold one.
    .replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, ' ')
    // An email address reads the same shown or hidden by Cloudflare, which hides it on some answers and not others.
    .replace(/\[email(?:&#160;|&nbsp;|\s)protected\]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi, '(email)');
  const all = [pick(/<title[^>]*>([\s\S]*?)<\/title>/i), metaDescription(html), text].join('\n').replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(all).digest('hex');
}
