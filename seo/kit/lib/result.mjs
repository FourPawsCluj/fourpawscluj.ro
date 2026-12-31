/**
 * What the lines of seo/ledger.tsv mean: which rows are one line, until when a page is measured, and what a change did.
 * The commands (ledger.mjs, pick.mjs) and the tab SEO of Content Engine's dashboard use these same functions, so both say the same.
 * Nothing here is written in the ledger: the end of a wait, the clicks, the result of a page and "late" are worked out when they are asked for.
 */
import { readFileSync } from 'node:fs';
import { searchAnalytics } from './gsc.mjs';
import { parseTsv } from './tsv.mjs';

export const COLUMNS = ['date', 'page', 'plain', 'keyword', 'change', 'commit', 'removed', 'wait_for', 'until', 'result', 'reason'];
export const WORDS = ['better', 'worse', 'no change'];
/** The clicks of 28 days are compared; Google gives a day's numbers up to 3 days later. */
const WINDOW = 28;
const WAIT = 31;
/** Below this many clicks on both sides nothing can be told. */
const ENOUGH = 30;
const MORE = 1.5;
const LESS = 0.67;

const REPAIR = 'Take the file of the main branch (its last good version, when that one is mixed too) and add your own lines again with "ledger.mjs add".';

export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const isPage = (row) => row.page.startsWith('/');
/** "/x/", "/x" and "https://site/x/?a=1#b" are the same page. */
export const samePage = (page) => page.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';

/** The rows of a ledger's text; throws when it is not in this form (an older copy of the kit, or a merge that kept both sides). `file` names it in the message. */
export function parseLedger(text, file) {
  const { columns, rows } = parseTsv(text);
  if (columns.join() !== COLUMNS.join()) throw new Error(`${file} does not have the columns of this kit (${COLUMNS.join(', ')}). ${REPAIR}`);
  const bad = rows.find((r) => r._cells !== COLUMNS.length || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.page || !r.plain);
  if (bad) throw new Error(`${file} line ${bad._line} is not a line of this kit. ${REPAIR}`);
  return rows;
}
export const readLedger = (file) => parseLedger(readFileSync(file, 'utf8'), file);

/**
 * The lines a person reads, in the order of the file: rows of one day with the same words are one line with all their pages.
 * { date, plain, pages: ["/x/"], place, removed, waitFor, until, word, text, reason }: `place` is "" for pages, `word` and `text` are the
 * written result of a place (word null while there is none), `until` is "" for a planned place that waits for nothing yet.
 */
export function linesOf(rows) {
  const lines = new Map();
  const written = (r) => /^(better|worse|no change): *(.*)$/i.exec(r.result) || [];
  for (const r of rows) {
    const page = isPage(r);
    const key = [r.date, r.plain, page ? r.removed : r.page].join('\t');
    const had = lines.get(key);
    if (had) {
      if (page && !had.pages.includes(r.page)) had.pages.push(r.page);
      had.reason ||= r.reason;
      // git's union merge can keep a place's row twice, before and after it was closed or got a new day: the later state counts
      if (!page && !had.word) {
        const [, word, text] = written(r);
        if (word) Object.assign(had, { word: word.toLowerCase(), text });
        if (word || r.until > had.until) Object.assign(had, { waitFor: r.wait_for, until: r.until });
      }
      continue;
    }
    const [, word, text] = written(r);
    const removed = page && r.removed === 'yes';
    lines.set(key, {
      date: r.date, plain: r.plain, pages: page ? [r.page] : [], place: page ? '' : r.page, removed,
      waitFor: !page ? r.wait_for : removed ? 'Does the rest of the site keep its clicks?' : 'A month of clicks from Google',
      until: page ? addDays(r.date, WAIT) : r.until, word: word?.toLowerCase() ?? null, text: text ?? '', reason: r.reason,
    });
  }
  return [...lines.values()];
}

/** The change a page is still measured for on `today` ({ date, until, plain, removed }: the newest one), or null. A change of the same day does not count: both are one change to Google. */
export function measured(rows, page, today) {
  const on = rows.filter((r) => isPage(r) && samePage(r.page) === samePage(page) && r.date < today && today < addDays(r.date, WAIT)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return on ? { date: on.date, until: addDays(on.date, WAIT), plain: on.plain, removed: on.removed === 'yes' } : null;
}

/** The next change of one of the line's pages, up to `today`: { date, inside, removed, pages } (inside: before the 28 days end, so the result counts both; removed: the page was taken away; pages: how many of the line's pages), or null. */
export function changedAgain(line, lines, today) {
  const mine = new Set(line.pages.map(samePage));
  const shared = (l) => new Set(l.pages.map(samePage).filter((p) => mine.has(p))).size;
  const next = lines.filter((l) => (l.date > line.date || (l.date === line.date && l.removed && !line.removed)) && l.date <= today && shared(l)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  return next ? { date: next.date, inside: next.date < addDays(line.date, WINDOW), removed: next.removed, pages: shared(next) } : null;
}

const total = (days, from, to) => days.reduce((s, r) => (r.d >= from && r.d <= to ? { c: s.c + r.c, v: s.v + r.v } : s), { c: 0, v: 0 });
const percent = (before, after) => { const p = Math.round((after / before - 1) * 100); return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`; };
const minus = (a, b) => ({ c: Math.max(a.c - b.c, 0), v: Math.max(a.v - b.v, 0) });

/**
 * What a change of pages did, from Google's numbers ({ days: [{ d, c, v }], pages: { "/x/": [{ d, c, v }] } }: clicks and views a day), or null
 * while the 28 days after it have no numbers yet. The 28 days before the change against the 28 days after; the day of the change counts on neither side.
 * Better: at least 1.5 times the clicks, and 1.25 times against the rest of the site. Worse: two thirds or less, and 0.8 or less against the rest,
 * so Christmas or a fall of the whole site is not called our work. The word says what happened to the page, not that the change did it.
 * Pages removed or hidden on purpose lose their own clicks by design, so those clicks are no loss anywhere: a removal is judged by the rest of the
 * site; the rest never counts a page that any line of `lines` removed within the 56 days; and a change of a page that was removed before its own
 * 28 days ended has no result of its own.
 * { word: "better"|"worse"|"no change", text, clicks: [before, after], views: [before, after] }
 */
export function resultOf(line, numbers, lines) {
  const last = numbers.days.at(-1)?.d;
  const from = addDays(line.date, -WINDOW);
  const to = addDays(line.date, WINDOW);
  if (!line.pages.length || !last || last < to) return null;
  const sides = (days) => [total(days, from, addDays(line.date, -1)), total(days, addDays(line.date, 1), to)];
  const byPage = new Map(Object.entries(numbers.pages).map(([p, days]) => [samePage(p), days]));
  const sidesOf = (pages) => sides([...pages].flatMap((p) => byPage.get(p) ?? []));
  const removals = lines.filter((l) => l.removed && l.date >= from && l.date <= to);
  const gone = new Set(removals.flatMap((l) => l.pages.map(samePage)));
  const goneAfter = new Set(line.removed ? [] : removals.filter((l) => l.date >= line.date).flatMap((l) => l.pages.map(samePage)));
  const mine = new Set(line.pages.map(samePage));
  const kept = new Set([...mine].filter((p) => !goneAfter.has(p)));
  const answer = (word, text, [x, y]) => ({ word, text, clicks: [x.c, y.c], views: [x.v, y.v] });
  if (!kept.size) return answer('no change', mine.size === 1 ? 'The page was removed, so nothing to compare' : 'The pages were removed, so nothing to compare', sidesOf(mine));
  const own = sidesOf(kept);
  const away = sidesOf(new Set([...mine, ...gone]));
  const rest = sides(numbers.days).map((x, i) => minus(x, away[i]));
  const few = ([x, y]) => Math.max(x.c, y.c) < ENOUGH;
  const times = ([x, y]) => y.c / Math.max(x.c, 1);
  const move = ([x, y]) => (x.c ? percent(x.c, y.c) : `from 0 to ${y.c}`);
  if (line.removed) {
    if (few(rest)) return answer('no change', 'Too few clicks to tell', rest);
    return answer(times(rest) >= MORE ? 'better' : times(rest) <= LESS ? 'worse' : 'no change', `Rest of the site: clicks ${move(rest)}`, rest);
  }
  if (few(own)) return answer('no change', 'Too few clicks to tell', own);
  const known = !few(rest);
  const against = times(own) / (known ? Math.max(times(rest), 0.01) : 1);
  const word = times(own) >= MORE && against >= 1.25 ? 'better' : times(own) <= LESS && against <= 0.8 ? 'worse' : 'no change';
  const withSite = word === 'no change' && (times(own) >= MORE || times(own) <= LESS);
  return answer(word, `${withSite ? 'Moved with the site: clicks' : 'Clicks'} ${move(own)}${known ? `, rest of the site ${move(rest)}` : ''}`, own);
}

/** Google's clicks and views a day, for the site and for each page of `pages` (with and without its end slash: samePage), read only: what resultOf takes. */
export async function readNumbers(site, pages, { from, to }, read = searchAnalytics) {
  // (?-i): Google's expressions do not mind capital letters, addresses do
  const exactly = (page) => `(?-i)^${`${site.origin}${samePage(page)}`.replace(/\/$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$`;
  const window = { startDate: from, endDate: to, dimensions: ['date'] };
  const days = (rows) => rows.map((r) => ({ d: r.keys[0], c: r.clicks, v: r.impressions })).sort((x, y) => (x.d < y.d ? -1 : 1));
  const numbers = { days: days(await read(site, window)), pages: {} };
  const left = [...new Set(pages)];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let page = left.shift(); page !== undefined; page = left.shift()) {
      numbers.pages[page] = days(await read(site, { ...window, dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'includingRegex', expression: exactly(page) }] }] }));
    }
  }));
  return numbers;
}
