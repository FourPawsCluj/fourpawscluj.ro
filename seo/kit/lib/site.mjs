/**
 * The site's settings: seo/site.json in the site's repo (the folder above this kit copy), or the file named by
 * --site <file> or SEO_SITE. A path value may start with ~/ (the home folder).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const home = (p) => (typeof p === 'string' && p.startsWith('~/') ? join(homedir(), p.slice(2)) : p);

/** The value after a flag (`--state x`), or undefined. */
export const option = (argv, name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

export function loadSite(argv = process.argv.slice(2), env = process.env) {
  const file = option(argv, '--site') || env.SEO_SITE || join(KIT_DIR, '..', 'site.json');
  const site = JSON.parse(readFileSync(file, 'utf8'));
  if (!site.host) throw new Error(`${file}: "host" is missing`);
  site.file = file;
  site.dir = dirname(file);
  site.origin = `https://${site.host}`;
  site.work = home(env.SEO_WORK || site.work || `~/vd-programs/seo-loop/${site.host}`);
  site.indexnow = site.indexnow || {};
  site.gsc = site.gsc || {};
  site.serp = { country: 'us', language: 'en', devices: ['desktop', 'mobile'], budgetUsd: 2, ...site.serp };
  return site;
}

/** Today in the form 2026-11-25, or the day `days` from it. */
export const day = (days = 0, from = new Date()) => new Date(from.getTime() + days * 86400000).toISOString().slice(0, 10);
/** Today on this computer's own clock and time zone: between midnight and 2 o'clock in Romania `day()` still says yesterday. */
export const localDay = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
