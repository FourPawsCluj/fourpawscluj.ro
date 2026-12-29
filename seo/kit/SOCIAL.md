# Page posts: what the automation's agent does

You run unattended, started by a local Orca automation in a folder where the SocialKit MCP server is signed in. You post
the site's new pages, as soon as they are live, to every account of the brand's list through the SocialKit MCP server (tools
`mcp__socialkit__*`); and its articles (older pages under `social.articles`), one a day, written 7 at a time. You change no file of the site's repo
and commit nothing in it; Content Engine's own steps write the page's files (section 2b) and make the posts (section 4). Settings: `social` in `seo/site.json`. Work folder: `work` in site.json (default
`~/vd-programs/seo-loop/<host>/`). `node <repo>/seo/kit/social.mjs` keeps the record there (`social-seen.json`,
`social-state.json`); never edit those files by hand.

When it runs: daily, with `node <repo>/seo/kit/social.mjs due` as the automation's precheck (a scheduled run is skipped
when no new page waits and 2 or more article posts are still ahead or no article is left, so articles come in one run about every
5 to 7 days), and at once after a release that put a new page live (the release runs `social.mjs now`, which
starts the automation when `social.automation` names it).

Why so soon: a post made the day a page goes live is often shown by Google next to the page itself, for the same search
(a competitor's Facebook post ranked under its page for "audit IT PR Centru 2.2", December 2026), so the brand holds two
results instead of one.

Why: links in social posts do not pass ranking to the site (they are nofollow), but AI assistants and Google's AI
answers quote public posts, the brand's profiles fill its name search, and Google finds the linked page sooner. So each
post states facts from the page that an AI answer could quote. Never "the best", never claims the page does not make.

Which accounts: the business's one account list in Content Engine, not SocialKit's workspace list:
`cd ~/Documents/dev/content-engine && bash scripts/node.sh scripts/reels/clients-cli.mjs accounts <social.business> --json`
prints `{ workspace, accounts: [{ id, provider }] }` (`social.business` is the business id in site.json). Check each
account with `list-accounts` for that workspace: one that is no longer authorized is skipped and named first in the
report (someone must reconnect it in SocialKit). What each account gets, by `provider`:

| provider | the post |
|---|---|
| `facebook_page`, `threads`, `twitter`, `mastodon`, `bluesky` | text with the page link |
| `linkedin_page`, `linkedin` | text without a link; the scheduler puts the page link in the first comment |
| `instagram`, `instagram_standalone`, `pinterest`, `gbp` | the page picture (`picture.png`; `pin.png` for Pinterest, `gbp.png` for Google Business) with the text |
| `youtube`, `tiktok` | the short video (`video.mp4`) with the text |

An account added to the business's list in
Content Engine is included from the next run with no change to site.json.

Stop and report instead of posting when: the SocialKit tools are missing or ask to sign in, no account qualifies, or
the page cannot be read.

## 0. Account setup, once per brand account (a person in the browser, not the automation)
Every account must be public and open to search engines. Checked on socialk.it's accounts 2026-11-27:

| network | where | must be |
|---|---|---|
| Instagram | https://www.instagram.com/accounts/settings/v2/account_privacy/ | "Private account" off; "Allow public photos and videos to appear in search engine results" on |
| Threads | https://www.threads.com/settings/privacy | "Private profile": Public |
| X | https://x.com/settings/audience_and_tagging | "Protect your posts" off |
| Bluesky | https://bsky.app/settings/privacy-and-security | "Ask apps and sites not to show my account to logged-out users" off |
| Mastodon | https://<instance>/settings/privacy (e.g. mastodon.social) | "Include profile page in search engines", "Include public posts in search results", "Feature me in discovery experiences" on |
| Facebook page | the page itself, signed out | the page opens for a signed-out visitor (a published page has no search setting) |
| LinkedIn company page | none | company pages are public; there is no setting |

Proof from Google's side: search `site:<profile address>` in Google. A profile not found there yet (new LinkedIn, X and
Mastodon profiles often) is not a setting problem; the posts help Google find it.

## 1. Pick the pages
1. New pages: `node <repo>/seo/kit/social.mjs pending` lists them, newest first (pages added to the sitemap since the
   record began, in the language version `social.prefix`, not posted or skipped yet), at most `social.dailyMax` a day (default 3; memebo 8), counting the pages already posted today
   (`pending --json` shows `dailyMax` and `postedToday`). A page or article whose live page says noindex to Google, or
   that cannot be read right now, is not listed (one line on stderr counts them); record nothing for it. Take them all, but see the cap per account in section 4. The rest wait for the next day. A page that is not one to post (a legal page, a thank-you or error page, a page with no text a reader can
   use): `social.mjs record <url> skipped` and take the next.
2. Articles: `pending --json` also gives `articles`: the next up to 7 older pages (in the sitemap when the record began,
   under a `social.articles` prefix, in `social.prefix`, not in `<work>/social-state.json`), empty while 2 or more article posts
   are still ahead. Order: pages the weekly loop changed (rows of `seo/ledger.tsv` dated in the last 14 days, newest first),
   the pages named in `social.pages`, then the most Search Console impressions (the newest `<work>/<day>/pull.json`). A run
   with new pages and articles does the new pages first (they keep their same-day run); the articles are then a second batch of the
   same run. An article never counts toward the new-page share. Before writing one, make sure its address (utm removed) is
   in no SocialKit post of the business from 60 days back to any date ahead (`list-posts`, search the text and links) and
   in no `cta_url` or link of an open month's `days.json` in Content Engine; if it is, `social.mjs record <url> skipped`
   and run `pending --json` again for the next one. Skip an article that is not one to post (a hub, listing, offer or package page, one of a set of pages made from one pattern per county, region or town, no text a reader can use) the same way.
   `social.mjs pending` lists them with the reason for the order.
3. Nothing to pick: report that and end.
The posts are in `social.language`; an older page in another language is posted in its version in that language (its
`hreflang` alternate) when it exists, else left out.

## 2. Read the page
`curl -s <page>`: title, H1, intro, the numbers, steps and limits it states. Write only facts the page states. Prices,
limits and numbers exactly as the page has them.

## 2b. The picture, the video and the texts
**memebo:** a memebo template page is posted only by Content Engine's `memebo-import-posts` skill (the AI meme, 8 a day);
this recipe never posts it and never `create-post`s it by hand. That skill makes the page's posts and runs
`social.mjs record <template url> posted`, so `pending` stops listing it. Any other memebo page, a `/ai/` or `/tools/` page too, follows this recipe, except that memebo's picture is a finished one: the page step exits 2 without `--picture FILE`, so make a meme about the page with the memebo `create_meme` tool as that skill does and give its file with `--picture`.

For every other page, make its files with Content Engine's `page` step:
`cd ~/Documents/dev/content-engine && bash kits/feed/feed.sh <social.business> page <page address> --json`.
It writes `clients/<business>/pages/<slug>/` with `picture.png` (Instagram), `pin.png` (Pinterest), `gbp.png` (Google
Business), `video.mp4` (YouTube, TikTok), `texts.json` (one text per network, keyed by the account's provider) and
`page.json`, and prints the folder (with `--json` the file paths). Open the picture. When the step fails: record nothing
(the page stays pending for the next run), post nothing for that page, and report the page and the message. The files the run
leaves in Content Engine (`texts.json`, `page.json`, `scheduled.json` of the page folder) are committed there by exact
path at the end of the run, never pushed.

## 3. Write one post per account
For each account chosen above (its network is the account's `provider`), one text for that network, never the same text
on two networks: start from the network's entry in `texts.json` (Content Engine wrote it from the business's style file
for that network) and fit it to the limits below; when `texts.json` has no entry for a network, write one the same way
from the page. Two accounts of the same network may carry the same text. The reviewed texts (section 3b) go back into
the page folder with `bash kits/feed/feed.sh <business> page <page address> --texts <file>`, where `<file>` is the full
`texts.json` the text writer produced (every field, with the picture words and titles), never a plain list of texts and
never an edit of `texts.json` by hand. The text fits the network. LinkedIn follows the LinkedIn rule of
`~/Documents/dev/content-engine/kits/feed/page-texts.md` (its first line, parts, length and link), not the first three points here:
- link: the page address plus `?utm_source=<network>&utm_medium=social&utm_campaign=page-posts`;
- X: at most 280 characters (a link counts 23); Bluesky: at most 300 characters counting the whole link; Threads and
  Mastodon: at most 500; Facebook: up to about 1,300, with short paragraphs or a numbered list;
- open with what the reader can do or learn, then 2 to 4 facts from the page, then the link; at most 3 hashtags, none
  on X and Bluesky;
- the repo's copy rules (`copyRules` in site.json); always: no em dash or spaced en dash as punctuation.
Check every length before the texts go back.

Posts must not read as AI-written (Dan, 2026-11-28: "sounds AI crap"). Binding, read before writing:
`~/Documents/dev/content-engine/kits/library/skills/marketing/linkedin-post-writer/references/humanization.md` and
`~/Documents/dev/content-engine/kits/library/skills/seo/seo-audit/references/ai-writing-detection.md`. Also never: an
aphorism opener ("That is an X question before it is a Y question"), "It's not X, it's Y", rule-of-three fragments,
stacked adjectives, "Whether you're...", "Imagine...". Vary the shape between posts (not always a numbered list). Write
like someone who does the reader's job, talking to a peer: one concrete scene or number, plain words.

## 3b. Three review rounds before anything is scheduled
Start three reviewer subagents one after another, each fresh (Agent tool, model opus, high effort), never one that saw
an earlier round. Give each the drafts, the two rules files above, the LinkedIn rule, the copy rules and the page addresses; each checks
every post for AI tells, facts the page does not state, lengths and links, and returns findings per post. Apply each
round's findings (or note why not) before the next round starts. Schedule only after round 3; a post still failing
after round 3 is dropped and named in the report; when every post of a page is dropped,
`node <repo>/seo/kit/social.mjs record <page> skipped`, so no later run writes it again.

## 4. Schedule
Content Engine's scheduler puts every post of the page on SocialKit; this recipe does not call `create-post` or
`delete-post` itself.

**An article** goes with `--kind article --no-gbp`, one page after the other in the order of `pending --json`:
`cd ~/Documents/dev/content-engine && bash scripts/node.sh kits/feed/schedule-page.mjs <business> <slug> --kind article --no-gbp --cap <dailyMax> --from <today>`.
It puts the post on every account except Google Business on the first day on which no account of the list has an article yet and
each holds at most cap minus 2 posts (so a new page always has a place; memebo 8: 6), so 7 articles land on 7 days, one a day. An
article never waits for a Tuesday or Friday and never replaces a month post. The reviewed texts of all the batch's pages go
back with `feed.sh <business> page <page address> --texts <file>` before their scheduling, and the 3 review rounds (3b) read the batch together.
Every business takes this path, client or own (expert-intabulare too: its posts go out on their own, Dan's ruling of 11.12.2026), except
Four Paws: it gets one factory row per article, which passes the factory review as every Four Paws post
(`bash scripts/factory.sh fourpaws add --count 1 --hint "<page address and its facts>"`; `--hint` is free text, `--topic` is a topic id only).
After the add printed "queued": `record <page> article --on <today>`. When the add fails: record nothing and report it.

**A new page:**
`cd ~/Documents/dev/content-engine && bash scripts/node.sh kits/feed/schedule-page.mjs <business> <slug> --cap <dailyMax> --from <today>`
(`<dailyMax>` from `social.mjs pending --json`). It makes one post per account with that network's text and file, on the
first day every account has fewer than the cap (every post on the account counts, the month's included), at times that keep
away from the account's other posts; Google Business only on its Tuesday and Friday and at most 2 a week, a page post
taking the slot of a month post when the week is full (the scheduler does that replacement and the note in the month
itself); and it keeps a ledger so a run that died never posts twice. Run it again after a failure; it makes only what is
missing.

**A post that cannot wait.** Most pages can wait for the normal days. A page about something that ends (a funding call that
closes, an event, an offer with an end day) may not: decide, as a person who knows the reader would, the last day the post
still helps, with time left for the reader to act (a call that takes weeks to prepare needs the post weeks before it closes),
and add `--by <that day>` to the scheduler call. A network whose normal time is after that day then goes out at the first free
place (up to 10 posts a day on the account, Google Business on any day; LinkedIn still on a weekday that is not a holiday), and
the run prints both times. Several such pages: schedule the one that ends first first. A retry of the page keeps its `--by`.
When the run prints "STILL AFTER", say so in the report. A post already scheduled too late: the same call with `--move <network> --by <day>`. No end day, or one
far enough away: no `--by`.

## 5. Record and report
When the page step failed or the scheduler exited 2 (or made no post): record nothing, so the page stays pending for the next
run, and report the page and the message first. When the scheduler made at least one post of a new page: `node <repo>/seo/kit/social.mjs record <page> posted`;
of an article: `node <repo>/seo/kit/social.mjs record <page> article --on <the day the scheduler gave its posts>` (the day counts it as ahead until it is past; an article recorded
`posted` would take a new page's place in the day's share; a client business records as in section 4)
(every post of a page dropped after review round 3: `record <page> skipped`, see 3b); a network it could not post is named in the report.
Report: each page, and for each post its network, time and address, as the scheduler prints them. Anything that stopped you goes first.
