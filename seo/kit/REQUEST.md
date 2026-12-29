# Daily indexing request: what the automation's agent does

You run in the site's repo, started by a local Orca automation. You change no file in the repo and make no commit.
Settings: `seo/site.json`. Work folder: `work` in site.json (default `~/vd-programs/seo-loop/<host>/`).

## 1. Inspect (slow: Google answers each page in about 7 seconds)
Run `node seo/kit/index-push.mjs inspect --minutes 45` as a background command (Claude Code: `run_in_background`) and wait
for it to finish. Never start a second one. If it fails, go on to step 2 anyway: the state keeps whatever was saved.

## 2. Pick the pages
`node seo/kit/index-push.mjs pick --max 10` (no Google calls; it reads the live pages to leave out noindex ones, which
can take some minutes when many are noindex: give it a 10 minute timeout). It prints the pages to ask Google to index and the
property to use for each, and writes the same to `<work>/<today>/request.json` (`[{url, property, coverage}]`). If pick
fails or there is no `request.json` for TODAY, report that and stop: never use another day's file. No pages listed:
report that and stop.

## 3. Ask Google, one page at a time
Use the MCP server `browser`, as the shared browser rule in `~/.claude/CLAUDE.md` says. Open Search Console. For each address in `request.json`:
1. open the property `request.json` names for it (a folder property when listed, else the domain property);
2. open URL inspection and enter the address;
3. when the page is not on Google, press REQUEST INDEXING and wait for "Indexing requested" (up to two minutes),
   then `node seo/kit/index-push.mjs record <url> requested`. Search Console often answers the first press with
   "Oops! Something went wrong" and takes the second: then close that message and press REQUEST INDEXING once more.
   When the second press fails too, `record <url> failed` and go on to the next address;
4. when the page is already on Google, press nothing and `record <url> indexed`.

Record the exact address as `request.json` has it. On "Quota exceeded": `record <url> quota` and stop. This is a normal
end of the day, not a problem: the pages not asked for stay on the list and the next day's run takes them, so nothing
waits for Dan. At any sign-in, code, captcha or access screen, stop and leave the tab open for Dan: never try to pass one.

## 4. Report
How many were requested, which addresses, the line from `node seo/kit/index-push.mjs status`, and anything that stopped
the run. End your run with the same text.
