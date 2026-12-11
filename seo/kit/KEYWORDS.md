# Keyword map: `seo/keywords.tsv`

One file per site, in the site's repo. Tab separated, UTF-8, first line is the header, one row per keyword.

| column | what goes in it |
|---|---|
| `keyword` | the search words as people type them, lower case (`buggy reservation software`) |
| `page` | the one page that answers it: a path starting with `/` (`/buggy-reservation-software/`), written exactly as the sitemap lists it |
| `role` | `main`: the keyword the page is built for (title, H1, first sentence). `also`: a variant the same page answers |
| `source` | `gsc` (the site already gets impressions for it) or `business` (a keyword the business must rank for) |
| `note` | free text: why, the decision, what not to do. May be empty |

Rules the check enforces (`node seo/kit/keywords-check.mjs`):
- **One page per keyword.** A keyword, compared lower case without accents, punctuation or extra spaces, and with its
  words in any order, appears on one row only. Two rows for one keyword is an error even when they name the same page.
  On a site with language versions (site.json `languages`, path prefixes such as `/es/`), the rule holds per language:
  `finsta` may have one row for `/glossary/finsta/` and one for `/es/glossary/finsta/`, never two `/es/` pages.
- A page has at most one `main` keyword. A second one is an error: split the page or make one of them `also`.
- `page` starts with `/`; `role` is `main` or `also`; `source` is `gsc` or `business`; no column is missing.
- With `--gsc <file>` (a weekly pull) it also lists each mapped keyword whose Search Console impressions go mostly to
  another page of the site in the same language: two pages competing for one keyword.

Example:

```tsv
keyword	page	role	source	note
buggy reservation software	/buggy-reservation-software/	main	gsc	Google serves the home page today; move it here
resort buggy app	/buggy-reservation-software/	also	business	
golf cart fleet management	/fleet-management/	main	business	
```
