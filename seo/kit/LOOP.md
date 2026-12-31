# Weekly search loop: what the automation's agent does

You run on Opus, high effort, in a fresh worktree of the site's repo, started by a local Orca automation. You decide;
nobody is watching. The repo's AGENTS.md files, copy rules and release procedure rule here: read the root AGENTS.md
first. Where a repo or folder has no AGENTS.md, its CLAUDE.md holds the rules, here and below. Settings:
`seo/site.json`. Work folder (pulls, briefs, report): `work` in site.json (default `~/vd-programs/seo-loop/<host>/`), one folder per day.

Stop and report (step 10) instead of going on when: a script exits non-zero twice, the keyword map breaks a rule you
cannot fix from the facts, the repo's checks fail on main before you change anything, or main cannot be merged cleanly.

## 1. See what earlier changes did
`node seo/kit/ledger.mjs results` (the last 7 days; after a week without a run `--days 14`, and so on). Keep its lines for the report. For each "Late" line find the answer to its question,
then `node seo/kit/ledger.mjs close --plain "<its words>" --result "better: <one short sentence>"` (or `worse:`, or
`no change:`), or give it a new day with `ledger.mjs wait --plain "..." --wait-for "...?" --until YYYY-MM-DD` and say why in
the report. Commit `seo/ledger.tsv`. A result says what happened to the page, not that the change did it: of pages nobody
changed, about a third get "worse" too, so one "worse" is no reason to undo a change.

## 2. Pull this week's numbers and check the map
```sh
node seo/kit/pull.mjs
node seo/kit/keywords-check.mjs --gsc <work>/<today>/pull.json
```
Competing pages it lists are candidates for this week (decide which page owns the keyword; the other links to it).

## 3. Pick at most 3 pages
`node seo/kit/pick.mjs --max 3`. Read `picks.md` and judge each row: drop a page that must not change (legal, pricing
set by the owner, a page another session is changing: `git log -5 -- <its file>` and `orca worktree ps --json`),
and any keyword that is not the business's (wrong meaning, a competitor's brand). Edit `picks.json` to
match. Main keywords only: those the site already gets impressions for, plus its business keywords.

## 4. What Google shows
`node seo/kit/serp.mjs` (it reads the day's picks.json; each language version is looked up in its own market). It refuses when the budget is used up: then go on without
it and say so. One pull per week; never re-pull to chase a better picture.

## 5. Briefs
`node seo/kit/brief.mjs`. Read each brief and add, under "What to write", the decisions only you can make: the facts
the page must state (from the repo), what the top pages and the AI Overview get wrong, the links to add.

## 6. Write and review, one page at a time
For each brief start a writer subagent on **Sonnet, high effort** (Agent tool, model sonnet), in this worktree, with:
the brief's path, `seo/kit/REVIEW.md`, the repo's AGENTS.md rules for the page's folder, and "change only this page
and the links the brief names; keep the page's address; do not touch seo/; do not commit".
Then start a reviewer subagent on **Opus, high effort** with the brief, REVIEW.md and the diff of that page's files
only (`git diff -- <its files>`); it returns PASS or FAIL with findings. On FAIL, send the findings to the writer once;
a second FAIL drops the page this week (`git checkout -- <its files>`) and goes in the report.
On PASS: add the page's main keyword to `seo/keywords.tsv` if it is not there, run
`node seo/kit/keywords-check.mjs`, and commit that page's files and the map with exact paths, before the next page.

## 7. Check and record
Run the repo's checks for the changed files (its AGENTS.md names them; for a website at least its build). Then, per
page, `node seo/kit/ledger.mjs add --page <path> --plain "<sentence>" --keyword "<k>" --change "<one line>" --commit <its sha>`,
and commit `seo/ledger.tsv`. `--plain` is one short English sentence for the owner of the site, who reads it on a page:
what changed for a visitor, no codes, no file names, at most 90 letters. Pages that got the same change share one `add`
(`--page` repeats) or the same `--plain`: they are one line. Pages removed or hidden from Google on purpose get `--removed`. A planned line
whose work is now live is taken out: `ledger.mjs drop --plain "<its words>"`.

A page outside the picks (a link added elsewhere, a fix) is checked before you touch it:
`node seo/kit/ledger.mjs check <path>`. Exit 1: it is still being measured, so leave it for later and say so in the report.
Only a wrong statement to customers is corrected at once, and added with `--anyway "<why it could not wait>"`. A changed
page is added like the picks.

## 8. Publish
Merge main into the branch and rerun the checks. Then follow the repo's own rules: where its AGENTS.md lets an agent
merge, release (site.json `release`) and push, do that; where it does not (for example "Dan pushes; agents do not", or
a person decides when to release), stop at the ready branch and say so in the report. The release tells IndexNow
which pages changed; if the repo's release has no IndexNow step yet, run `node seo/kit/indexnow.mjs` after the new
site answers. Check each changed page on the live site (title and description in the HTML).

## 9. Leads, key events and indexing
**Key events in Google Analytics.** Only when site.json has `ga.measurementId` and `ga.events` is not empty (else say
"no key events set up" in the report and go on). With the MCP server `browser`, as the shared browser rule in
`~/.claude/CLAUDE.md` says: open Google Analytics, Admin, Data streams, and find the web stream whose measurement ID is exactly
`ga.measurementId`. Confirm that ID on screen before any change; the property that owns it is the only one you touch,
never another property of the account. Then Admin, Data display, Events: for each name in `ga.events` that is in the
Recent events tab and not yet a key event, mark it as a key event (the star or the row menu "Mark as key event"), and read
it back on the Key events tab. Change nothing else. Stop at any sign-in, code or access screen, leave the tab open for Dan and say so. One report
line per name: key event done today, already done, or not received yet.

**Leads.** `node seo/kit/leads.mjs` (last 7 days to yesterday; Google Analytics, or GoatCounter when site.json has a `goatcounter` block). Keep its output for the report; an error line (no key yet) goes in the report as it is.

**Indexing.** `node seo/kit/index-push.mjs status` (counts only, no Google calls; never `inspect` here: the daily indexing
run does that) and keep its one line. `index-push.mjs` is the one indexing capture of every site: this loop runs no
other URL Inspection snapshot or tracker.

A script that exits non-zero goes in the report with its message; it does not stop the loop.

## 10. Report
Write `<work>/<today>/report.md`, in plain words, in this order: what changed for visitors (page, keyword, the new
title), what results came in and what is late (step 1), what was dropped or blocked and why, what was spent on Apify
(`node seo/kit/serp.mjs --spent`), then "Leads from the site": the output of `leads.mjs` as it is, plus one line naming
the pages that brought a key event this week (the "By first page" table), or "none yet", plus the key-event lines of
step 9; then the indexing line from `index-push.mjs status`. End your run with the same text. When site.json `reportTo` names an Orca terminal
that is live, send it there too: `orca orchestration send --to <reportTo> --subject "<host>: weekly search loop" --body "<three lines>"`.

## 11. Clean up
Never remove this run's own worktree, branch or terminal, and never close its tab: Orca marks a run "dispatch_failed"
when its worktree or terminal disappears before the run ends, even when the work is fine. This run's own worktree is
removed by the next run.
Instead remove the worktrees of this loop's EARLIER runs (`orca worktree ps --json`: same repo, display name
`auto-*-weekly-search-loop-run-*`, not this run's path): only one with no uncommitted changes (`git -C <path> status
--porcelain` empty) whose branch is in main (`git merge-base --is-ancestor <branch> <main>`), with
`git worktree remove <path>` and `git branch -d <branch>`. One that fails either check stays, and the report names it.
A branch left ready for a person stays, and the report names it. Then end the turn.
