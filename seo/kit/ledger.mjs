#!/usr/bin/env node
/**
 * The record of every change published: seo/ledger.tsv in the site's repo, one row for each page (or place) of a change.
 * Columns and rules: lib/result.mjs, which also works out what is never written here (until when a page is measured,
 * its result from Google's numbers, late). Only `results` calls Google, and it writes nothing. `check` and `add` also read the ledger of the main branch on origin.
 * Rows of other changes keep their bytes: parallel branches merge this file with git's `union`.
 *
 * Usage (every command takes --site <site.json>):
 *   node seo/kit/ledger.mjs add --page /x/ [--page /y/ ...] --plain "..." [--keyword "..."] [--change "..."] [--commit <sha>] [--date YYYY-MM-DD] [--removed] [--anyway "<why>"]
 *   node seo/kit/ledger.mjs add --place "G2, Capterra" --plain "..." [--wait-for "...?" --until YYYY-MM-DD] [--change "..."] [--commit <sha>] [--date YYYY-MM-DD]
 *   node seo/kit/ledger.mjs wait --plain "..." [--date YYYY-MM-DD] [--place "..."] --wait-for "...?" --until YYYY-MM-DD
 *   node seo/kit/ledger.mjs close --plain "..." [--date YYYY-MM-DD] [--place "..."] --result "better|worse|no change: ..."
 *   node seo/kit/ledger.mjs drop --plain "..." [--date YYYY-MM-DD] [--place "..."]   # planned work, once it is done or given up
 *   node seo/kit/ledger.mjs drop --plain "..." --page /x/   # a page that was added by mistake
 *   node seo/kit/ledger.mjs check /x/ [/y/ ...]     # may I change it? exit 1: still being measured
 *   node seo/kit/ledger.mjs results [--days 7]      # results of the last days, late lines, how many still wait
 *   node seo/kit/ledger.mjs show                    # every line with its state
 * Exit codes: 0 good, 1 the answer is no (measured, refused, not found), 2 wrong use.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSite, localDay } from './lib/site.mjs';
import { COLUMNS, addDays, changedAgain, linesOf, measured, parseLedger, readLedger, readNumbers, resultOf, samePage, isPage } from './lib/result.mjs';

class Stop extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}
const wrong = (message) => new Stop(message, 2);

/** "28 January", with the year when it is 300 days or more from today: nearer, the month alone says it. */
export const shown = (date, today) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(Math.abs(Date.parse(date) - Date.parse(today)) < 300 * 86400000 ? {} : { year: 'numeric' }) })
  .format(new Date(`${date}T00:00:00Z`));

const realDate = (value, flag) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || addDays(value, 0) !== value) throw wrong(`${flag} needs a date like 2027-01-28, not "${value}"`);
  return value;
};

/** The rules of the words the owner of the site reads; returns the text, or says which rule it breaks. */
export function words(value, flag) {
  const text = value.trim();
  const rule = !text ? 'it is empty'
    : /[\t\r\n]/.test(value) ? 'it has a tab or a line break'
      : [...text].length > 90 ? `it has ${[...text].length} letters, the most is 90`
        : /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/.test(text) ? 'it has a commit code'
          : /[\w-]\.(tsx?|jsx?|mjs|cjs|jsonc?|mdx?|tsv|csv|s?css|html?|ya?ml|toml|sh|py|php|rb|go|sql|xml|txt|vue|svelte|astro)\b/i.test(text.replace(/\b(Node|Vue|Next|Nuxt|React|Three)\.js\b/g, '$1')) ? 'it has a file name'
            : /—|\s–|–\s/.test(text) ? 'it has a dash between parts of the sentence'
              : null;
  if (rule) throw new Stop(`${flag} refused, ${rule}: "${text}"`);
  return text;
}
const question = (value) => {
  const text = words(value, '--wait-for');
  if (!text.endsWith('?')) throw new Stop(`--wait-for refused, it must be a question that ends with "?": "${text}"`);
  return text;
};
const after = (until, date) => {
  if (realDate(until, '--until') <= date) throw new Stop(`--until ${until} must be after the day of the line, ${date}`);
  return until;
};

/** The flags of each command; `true` marks one without a value, `[]` one that can repeat. */
const FLAGS = {
  add: { page: [], place: 1, plain: 1, keyword: 1, change: 1, commit: 1, date: 1, removed: true, anyway: 1, 'wait-for': 1, until: 1 },
  wait: { plain: 1, date: 1, place: 1, 'wait-for': 1, until: 1 },
  close: { plain: 1, date: 1, place: 1, result: 1 },
  drop: { plain: 1, date: 1, place: 1, page: 1 },
  check: {},
  results: { days: 1 },
  show: {},
};

function parse(command, argv) {
  const known = { ...FLAGS[command], site: 1 };
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) { rest.push(argv[i]); continue; }
    const name = argv[i].slice(2);
    if (!Object.hasOwn(known, name)) throw wrong(`${command} does not take ${argv[i]}`);
    if (known[name] === true) { flags[name] = true; continue; }
    const value = argv[i += 1];
    if (value === undefined || value.startsWith('--')) throw wrong(`--${name} needs a value`);
    if (Array.isArray(known[name])) (flags[name] ||= []).push(value);
    else flags[name] = value;
  }
  if (rest.length && command !== 'check') throw wrong(`${command} does not take "${rest[0]}"`);
  return { flags, rest };
}

/** A path of the site, as written; a full address of the site loses its origin. */
function pathOf(value, site) {
  let page = value.trim();
  if (!page) throw wrong('a page cannot be empty');
  if (/^https?:\/\//i.test(page)) {
    const rest = page.replace(/^https?:\/\//i, '');
    if (rest !== site.host && !['/', '?', '#'].some((c) => rest.startsWith(site.host + c))) throw wrong(`${page} is not an address of ${site.host}`);
    page = rest.slice(site.host.length) || '/';
  }
  page = page.replace(/[?#].*$/, '') || '/';
  if (!page.startsWith('/') || /\s/.test(page)) throw wrong(`a page starts with "/" and has no space: "${value}"`);
  return page;
}

const warning = (page, on, today) => `This page is still being measured until ${shown(on.until, today)}.
${page}
${shown(on.date, today)}: ${on.plain}
A new change now spoils that result. Wait, or write why it cannot wait.`;

/**
 * The rows of this checkout and those of the main branch on origin: a worktree that is behind would call a page free that another session changed.
 * No git, no network, or a main branch in another form: this checkout's rows alone.
 */
function allRows(file, dir) {
  const mine = existsSync(file) ? readLedger(file) : [];
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const attempt = (read) => { try { return read(); } catch { return null; } };
  const main = attempt(() => git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').trim()) || ['origin/main', 'origin/master'].find((b) => attempt(() => git('rev-parse', '--verify', b)));
  if (!main) return mine;
  attempt(() => git('fetch', '--quiet', 'origin', main.replace(/^origin\//, '')));
  return [...mine, ...(attempt(() => parseLedger(git('show', `${main}:./ledger.tsv`), main)) ?? [])];
}

const rowText = (row) => COLUMNS.map((c) => String(row[c] ?? '').replace(/[\t\r\n]+/g, ' ').trim()).join('\t');

function append(file, rows) {
  const had = existsSync(file) ? readFileSync(file, 'utf8') : `${COLUMNS.join('\t')}\n`;
  const lines = `${had.endsWith('\n') ? '' : '\n'}${rows.map(rowText).join('\n')}\n`;
  if (existsSync(file)) appendFileSync(file, lines);
  else writeFileSync(file, had + lines);
}

/** Writes the ledger with `change(row)` applied: a new row, null to take it out, undefined to leave its bytes as they are. */
function rewrite(file, change) {
  const text = readFileSync(file, 'utf8');
  const rows = parseLedger(text, file);
  let header = false;
  let i = 0;
  writeFileSync(file, text.split(/(?<=\n)/).map((line) => {
    if (!line.trim()) return line;
    if (!header) { header = true; return line; }
    const next = change(rows[i++]);
    if (next === undefined) return line;
    return next === null ? '' : rowText(next) + /\r?\n?$/.exec(line)[0];
  }).join(''));
}

function add(file, site, flags, today) {
  const { page, place, removed, anyway, until } = flags;
  if (!page === !place) throw wrong('add needs --page /path/ (one or more) or --place "...", not both');
  if (flags.plain === undefined) throw wrong('add needs --plain "..."');
  if (place && (removed || anyway !== undefined)) throw wrong('--removed and --anyway are only for pages');
  if (page && (flags['wait-for'] !== undefined || until !== undefined)) throw wrong('--wait-for and --until are only for work that is no page (--place)');
  const date = flags.date === undefined ? today : realDate(flags.date, '--date');
  const row = { date, plain: words(flags.plain, '--plain'), keyword: flags.keyword, change: flags.change, commit: flags.commit };
  if (existsSync(file)) readLedger(file); // a file in another form is refused before anything is written

  if (place) {
    const name = place.trim();
    if (!name || name.startsWith('/')) throw wrong(`--place names work that is no page, not "${place}" (a page uses --page)`);
    if (date <= today && (flags['wait-for'] === undefined || until === undefined)) throw wrong('work done needs --wait-for "...?" and --until YYYY-MM-DD: what will show that it worked, and by when');
    append(file, [{ ...row, page: name, wait_for: flags['wait-for'] === undefined ? '' : question(flags['wait-for']), until: until === undefined ? '' : after(until, date) }]);
    console.log(`ledger: added ${shown(date, today)}, ${name}: ${row.plain}`);
    return 0;
  }

  const pages = [...new Map(page.map((p) => pathOf(p, site)).map((p) => [samePage(p), p])).values()];
  if (date > today) throw new Stop(`${shown(date, today)} is in the future: a page is added when its change is live (planned work uses --place)`);
  const why = anyway === undefined ? '' : words(anyway, '--anyway');
  const rows = allRows(file, site.dir);
  const busy = pages.map((p) => [p, measured(rows, p, date)]).filter(([, on]) => on);
  if (busy.length && !why) {
    console.error(`${busy.map(([p, on]) => warning(p, on, today)).join('\n')}\nor add it with --anyway "<why it could not wait>"`);
    return 1;
  }
  const hurried = new Set(busy.map(([p]) => p));
  append(file, pages.map((p) => ({ ...row, page: p, removed: removed ? 'yes' : '', reason: hurried.has(p) ? why : '' })));
  console.log(`ledger: added ${shown(date, today)}, ${pages.length === 1 ? pages[0] : `${pages.length} pages`}: ${row.plain} (measured until ${shown(addDays(date, 31), today)})`);
  return 0;
}

/** Takes one page out of a line that was added by mistake. */
function dropPage(file, site, flags, today) {
  const page = samePage(pathOf(flags.page, site));
  const plain = flags.plain.trim();
  const mine = (r) => isPage(r) && samePage(r.page) === page && r.plain === plain && (!flags.date || r.date === realDate(flags.date, '--date'));
  const found = existsSync(file) ? readLedger(file).filter(mine) : [];
  const days = [...new Set(found.map((r) => r.date))];
  if (!days.length) throw new Stop(`no line "${plain}" has the page ${flags.page}`);
  if (days.length > 1) throw new Stop(`lines of ${days.join(' and ')} say "${plain}": name one with --date`);
  rewrite(file, (r) => (mine(r) ? null : undefined));
  console.log(`ledger: dropped ${flags.page} of ${shown(days[0], today)}: ${plain}`);
  return 0;
}

/** wait, close, drop: the open line without a page that has these words. */
function edit(command, file, site, flags, today) {
  if (flags.plain === undefined) throw wrong(`${command} needs --plain "..." (the words of the line)`);
  if (command === 'drop' && flags.page !== undefined) return dropPage(file, site, flags, today);
  if (command === 'wait' && (flags['wait-for'] === undefined || flags.until === undefined)) throw wrong('wait needs --wait-for "...?" and --until YYYY-MM-DD');
  if (command === 'close' && flags.result === undefined) throw wrong('close needs --result "better: ...", "worse: ..." or "no change: ..."');
  const date = flags.date === undefined ? null : realDate(flags.date, '--date');
  const plain = flags.plain.trim();
  const lines = existsSync(file) ? linesOf(readLedger(file)) : [];
  const open = lines.filter((l) => !l.pages.length && !l.word);
  const place = flags.place?.trim();
  const named = (l) => l.plain === plain && (!date || l.date === date) && (place === undefined || l.place === place);
  const found = open.filter(named);
  if (!found.length) {
    if (lines.some((l) => l.pages.length && named(l))) throw new Stop(`"${plain}" is a line with pages: its result is worked out from Google, nothing is written for it${command === 'drop' ? ' (a page added by mistake: name it with --page)' : ''}`);
    throw new Stop(`no open line without a page says "${plain}"${date ? ` on ${date}` : ''}. Open:\n${open.map((l) => `  ${l.date}  ${l.plain}  (${l.place})`).join('\n') || '  none'}`);
  }
  const days = [...new Set(found.map((l) => l.date))];
  if (days.length > 1) throw new Stop(`lines of ${days.join(' and ')} say "${plain}": name one with --date`);
  const places = [...new Set(found.map((l) => l.place))];
  if (places.length > 1) throw new Stop(`"${plain}" stands for ${places.map((x) => `"${x}"`).join(' and ')}: name one with --place`);
  const set = command === 'wait' ? { wait_for: question(flags['wait-for']), until: after(flags.until, days[0]) } : {};
  if (command === 'close') {
    const [, word, text] = /^(better|worse|no change):(.*)$/is.exec(flags.result) || [];
    if (!word) throw new Stop(`--result refused, it starts with "better:", "worse:" or "no change:": "${flags.result}"`);
    set.result = `${word.toLowerCase()}: ${words(text.replace(/^ +/, ''), '--result')}`;
  }
  rewrite(file, (r) => (!isPage(r) && !/^(better|worse|no change):/i.test(r.result) && r.date === days[0] && r.plain === plain && r.page === places[0] ? (command === 'drop' ? null : { ...r, ...set }) : undefined));
  console.log(`ledger: ${command === 'drop' ? 'dropped' : command === 'close' ? 'closed' : `waiting until ${shown(set.until, today)}`}: ${plain}`);
  return 0;
}

function check(file, site, pages, today) {
  if (!pages.length) throw wrong('check needs a page: check /x/');
  const paths = pages.map((p) => pathOf(p, site));
  const rows = allRows(file, site.dir);
  let code = 0;
  for (const page of paths) {
    const on = measured(rows, page, today);
    if (on) {
      console.log(warning(page, on, today));
      code = 1;
    } else {
      const again = rows.some((r) => isPage(r) && r.date === today && samePage(r.page) === samePage(page));
      console.log(`${page} is free to change.${again ? ' (changed today already: one more change today counts as the same change)' : ''}`);
    }
  }
  return code;
}

const late = (line, today) => !line.pages.length && !line.word && (line.until || line.date) < today;
const daysFrom = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** The lines whose `until` lies in the last `days` days, today included. */
export const cameIn = (lines, today, days) => lines.filter((l) => l.until && l.until <= today && l.until > addDays(today, -days));

/** What `results` prints; `numbers` is what readNumbers gave for the pages of cameIn(). */
export function report(lines, numbers, today, days) {
  const out = [];
  for (const l of cameIn(lines, today, days)) {
    const head = `${shown(l.date, today)}: ${l.plain}`;
    if (!l.pages.length) {
      if (l.word) out.push(head, `  ${l.place}`, `  ${l.word}: ${l.text}`);
      continue;
    }
    out.push(head, `  ${l.pages.join(', ')}`);
    const r = resultOf(l, numbers, lines);
    if (!r) out.push('  No result yet: Google has not given the numbers of all 28 days.');
    else out.push(`  ${r.word}: ${r.text}`, `  ${l.removed ? 'rest of the site: ' : ''}clicks ${r.clicks[0]} → ${r.clicks[1]}, views ${r.views[0]} → ${r.views[1]}`);
    const again = changedAgain(l, lines, today);
    if (again) out.push(`  ${again.removed ? 'Removed' : 'Changed again'} on ${shown(again.date, today)}${again.inside && !again.removed ? ': the result counts both changes' : ''}.`);
  }
  for (const l of lines.filter((x) => late(x, today))) {
    out.push(`Late, ${count(daysFrom(l.until || l.date, today), 'day')}: ${l.until ? `${l.waitFor} (${l.plain})` : `${l.plain} (planned, waits for nothing yet)`}`);
  }
  const waiting = lines.filter((l) => (l.pages.length ? l.until > today || (cameIn([l], today, days).length && !resultOf(l, numbers, lines))
    : !l.word && l.date <= today && !late(l, today))).length;
  out.push(`ledger: ${count(waiting, 'line')} still waiting`);
  return out.join('\n');
}

async function results(file, site, flags, today) {
  const days = Number(flags.days ?? 7);
  if (!Number.isInteger(days) || days < 1) throw wrong('--days needs a whole number of 1 or more');
  const lines = existsSync(file) ? linesOf(readLedger(file)) : [];
  const due = cameIn(lines, today, days).filter((l) => l.pages.length);
  const numbers = due.length
    ? await readNumbers(site, [...due, ...lines.filter((l) => l.removed)].flatMap((l) => l.pages), { from: addDays(due.map((l) => l.date).sort()[0], -28), to: today })
    : { days: [], pages: {} };
  console.log(report(lines, numbers, today, days));
  return 0;
}

function show(file, today) {
  for (const l of existsSync(file) ? linesOf(readLedger(file)) : []) {
    const state = l.word ? `${l.word}: ${l.text}`
      : l.pages.length ? (l.until > today ? `being measured until ${shown(l.until, today)}` : `measured until ${shown(l.until, today)}, its result comes from Google`)
        : late(l, today) ? `late, ${count(daysFrom(l.until || l.date, today), 'day')}${l.until ? `: ${l.waitFor}` : ''}`
          : l.date > today || !l.until ? `planned for ${shown(l.date, today)}`
            : `waiting until ${shown(l.until, today)}: ${l.waitFor}`;
    console.log(`${l.date}  ${l.plain}  [${l.pages.join(', ') || l.place}]  ${state}`);
  }
  return 0;
}

async function run([command, ...argv]) {
  if (!Object.hasOwn(FLAGS, command ?? '')) throw wrong(`${Object.keys(FLAGS).join(' | ')}`);
  const { flags, rest } = parse(command, argv);
  const site = loadSite(argv);
  const file = join(site.dir, 'ledger.tsv');
  const today = localDay();
  if (command === 'add') return add(file, site, flags, today);
  if (command === 'check') return check(file, site, rest, today);
  if (command === 'results') return results(file, site, flags, today);
  if (command === 'show') return show(file, today);
  return edit(command, file, site, flags, today);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await run(process.argv.slice(2));
  } catch (e) {
    console.error(`ledger: ${e.message}`);
    process.exitCode = e.code === 2 ? 2 : 1;
  }
}
