---
paths:
  - "seo/**"
  - "social/**"
---

# Search and page posts

## The search kit

- `seo/kit/` is a pinned copy of `~/Documents/dev/seo-kit`: never edit it here; change the kit, then `node ~/Documents/dev/seo-kit/install.mjs <repo>`.
- Settings `seo/site.json`, keyword map `seo/keywords.tsv` (`node seo/kit/keywords-check.mjs`), weekly loop recipe `seo/kit/LOOP.md`.
- Copy rules for every title, description and post: `AGENTS.md`, `DESIGN.md` and, for parks and pens, `.claude/rules/parks-and-map.md` (`copyRules` in `seo/site.json` names the same files).
- IndexNow: the key file is `src/static/<key>.txt` (key in `seo/site.json`); the release sends changed pages.
- Search Console (`gsc` in site.json) works only once the service account is Owner of the property `sc-domain:fourpawscluj.ro` (Dan's step); until then the daily indexing requests and the weekly loop's Search Console pull wait.

## The weekly search loop is off

It is switched off on purpose and stays off (Dan, 2026-12-28; Orca automation `a5526908`, disabled). Only if Dan switches it on again:

- It releases by itself: once its checks and the Opus review of each page pass, it merges its branch into `main`, runs `tools/release.sh` and checks the changed pages live (Dan's ruling, 2026-12-21).
- It stops at a ready branch only when a check or a review fails, or a sign-in or access screen blocks it.

## Page and article posts

Four Paws is a client, so every post is a carousel from the Four Paws factory in Content Engine and passes the factory review; the page-posts automation never calls SocialKit itself. `social/SOCIAL.md` stays the plan of the carousels.

1. For each page `node seo/kit/social.mjs pending` lists (or the article named in `social.articles`) it adds one factory row:

   ```bash
   cd ~/Documents/dev/content-engine && bash scripts/factory.sh fourpaws add --count 1 --hint "<page title>: <what the page states>; the caption ends with <page url>"
   ```

   `--topic` takes only an id of the factory's `make/topics.json` (dog-walks, home-visits, trust, bond, pet-behaviour, indoor-play), never a title: add it only when one fits, leave it out for the dog pens page.
2. Only after the add printed "queued": a new page `node seo/kit/social.mjs record <url> posted`, an article `node seo/kit/social.mjs record <url> article --on <today>`. When the add fails record nothing, so the page stays pending.
3. The factory queue starts by itself (no `start`). The carousel takes the next free factory slot, so a page post never pushes a carousel to a later day.

There is no "older page after 7 days" rule (kit 1.6.0): older pages go out only as articles, the ones named in `social.articles` (the dog pens page is the one Four Paws article; the home page is not, its posts already run as carousels).
