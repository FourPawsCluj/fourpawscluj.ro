---
paths:
  - "seo/**"
  - "social/**"
---

# Search and social posts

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

## No posts for pages or articles

A page or an article of the site gets no social post (Dan, 2026-12-31). The Four Paws posts are the carousels of the factory in Content Engine; `social/SOCIAL.md` stays their plan.
