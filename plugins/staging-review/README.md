# `staging-review`

The review gate between "the Viber says it's ready" and "the client gets the link". It reviews
every page of a Hydra staging (or dev) site against the client's HBIS brief and everything the
client has been told since, then either clears the site or hands the Viber a verified fix list.

Built by Kimberly Marshall from her own pre-client reviews. On the first run (2026-10-14),
all six sites marked "ready for client review" failed. The failures included an invented team
on a one-person business, the wrong state's phone number on every out-of-state page, items we
had told the client were fixed and weren't, and two sites whose contact forms couldn't send a
lead. This is the shared copy: no client names, domains, Slack IDs or Asana IDs, so it is safe
in this public repository.

Claude Code only. It needs the **Slack** and **Asana** connectors, a **browser** tool (the
built-in browser pane or Claude in Chrome), and bash with `curl` and `python3` (plus `npx` and Chrome for the local Lighthouse fallback).

## Install (once)

```
/plugin marketplace add ciwebgroup/claude-plugins
/plugin install staging-review@ciwg
```

Turn on updates so you get every improvement: `/plugin` → **Marketplaces** → `ciwg` →
**Enable auto-update**. Start a new session, then ask in plain words ("review my sites that
are ready for client review", "is examplehvac ready for the client?") or run
`/staging-review:staging-review`.

## What it checks, per site

| check | how |
| --- | --- |
| Brief accuracy: services, licences, phones, prices, warranty, staff, claims | background review agent with the brief, the live site's claims + every post-brief decision |
| **Removed services creeping back** (rebuilds start from legacy content + trade templates) | channel/helpdesk history of removal requests, checked against page text and `<title>`s |
| Spelling, grammar, capitalization, template bugs | the same agent, across every page |
| Code defects: broken images and links, old-domain links, canonicals, schema | the same agent, plus `curl` |
| **Lead forms can send** (`window.__PMS_CONFIG__` present) | `scripts/crawl.sh` |
| **Lead forms can be read** (override `globals.css` has the forms `@source`) | file check + contrast/axe run with the page scrolled and reveals forced visible |
| **375px mobile overflow** on every page | `scripts/mobile-scan.js` in the browser |
| **Mobile PageSpeed 90+** (LCP ≤ 2.5s, TBT ≤ 200ms, CLS ≤ 0.1) on home + key templates | `scripts/pagespeed.sh`: PSI, falling back to local Lighthouse 12; median of 3 lab runs |
| **Sidebar menus**: Service Areas + services in this city | `scripts/sidebar.py` |
| **Placement**: homepage, mega menu, sitemap HTML + XML, parent sidebar, final URLs only | crawl + astro-island props |
| **Town in the page**: H1, meta title and description name the town | the review agent |
| Visual: hero rendering, header controls, clipped badges | screenshots |
| **Forms post somewhere**: the submit helper reads its endpoint from `__PMS_CONFIG__`, not an empty build-time variable | file check + grep of the page JS |
| **Test lead** per form, confirmed in the PMS and the client's inbox (sent by the Viber, never by the operator) | Viber's proof on the task |
| **Phone numbers vs call tracking**: numbers WhatConverts won't swap, the Google listing's number, untracked booking buttons. Clients without call tracking only get the one-correct-number check | `scripts/phones.py` + the GBP listing |
| **Legacy URLs**: every old-site address ends on the right page in one hop, not a 404 or a generic hub | `scripts/legacy-redirects.py` |
| **First visit on a phone**: call button not covered by the cookie banner or chat; sticky call bar | `scripts/first-visit-cta.js` in the browser |
| **GA4 key events + Search Console API access** in place before launch | the tracking owner |
| **The build that goes live** matches the client branch | `/.hydra/deploy-state.json` |
| **Post-launch re-check** on production: build, WhatConverts (if the client has call tracking), GBP line, redirects, GA4/GSC, first visit | step 11, first business day after go-live |

Every agent claim is checked against the brief, the live site and the staging page before
it's posted. Each finding is sorted into **blocks the link** (broken or unreadable forms,
invented facts, wrong contact details, removed items back, placeholders) or **doesn't block**
(soft claims the client never confirmed go to the client to confirm; a sub-90 PageSpeed score
is a required Viber fix and a go-live blocker, not a link blocker; launch-readiness items
such as tracking, legacy redirects and the first-visit call button block go-live, not the
link). A claim the client's live site already makes is not an invented fact.

## What it does with a fail

1. Posts the full fix list on the tracker task, with the Viber @-mentioned. Asana is the
   only place the fix list goes; there is no Slack DM brief.
2. Moves Status to **Viber - Changes**.
3. If you want a nudge, drafts a one-line "check Asana" pointer for you to send.
4. If the client already has the link: recommends a two-line heads-up to the client, drafted
   top-level in their channel.
5. After you send, logs every message on the task with permalinks, and sets Last Client
   Contact (the send date) and Next Follow-Up Due (two business days on, unless the client
   named a timeline) without asking.

## The gate: it never messages a client

Every client message is a **draft** you read and send. Client replies go **top-level in the
channel, never in a thread**, because clients miss thread replies. Client drafts offer the
decision where the client's judgement is in play, and never promise the old site's look.

## Your working files live outside the plugin

Updates replace the plugin folder, so personal data lives in `~/.claude/staging-review/`:

| file | what |
| --- | --- |
| `config.json` | you as the operator: name, Slack user ID, Asana user GID. Asked once. |
| `asana-ids.json` | the tracker's project, field and option IDs, looked up by name on first run |

Crawls go in the session scratchpad and are thrown away.

## Scripts

All read-only against the site: plain `curl` GETs, no form submissions.

- `scripts/crawl.sh <work-dir> <url>`: every sitemap page plus the homepage, as HTML and text,
  and lists pages missing `__PMS_CONFIG__`.
- `scripts/pagespeed.sh <work-dir> <url> <path>...`: mobile PageSpeed, 3 runs per page, median
  vs the 90+ bar, with the LCP element named. Set `PAGESPEED_API_KEY` to stay on PSI.
- `scripts/sidebar.py <work-dir>`: the two-menu check on every city page.
- `scripts/phones.py <work-dir> [swap-number ...]`: every phone number on the site, flagging
  numbers call tracking won't swap.
- `scripts/legacy-redirects.py <work-dir> <old-site-url> <target-url>`: reads the old site's
  sitemaps once, then follows every old address on staging (or production) and grades it ok,
  404, generic, chain or loop.
- `scripts/first-visit-cta.js`: pasted into the browser's JavaScript tool; clears this site's
  consent in your browser and checks the first screen at 375px for a covered call button.
- `scripts/mobile-scan.js`: pasted into the browser's JavaScript tool; scans every page in a
  375px iframe.
- `scripts/md2asana.py <fixlist.md> <viber-gid> "<opening>"`: fix list → Asana `html_text`
  with the @-mention.

## Contributing a lesson

Every rule came from a real review, so every change risks carrying a client identifier. Write
the lesson as a general rule. `npm test` fails the build on Slack IDs, Asana GIDs, message
timestamps, draft IDs and email addresses. Client names can't be pattern-checked without
publishing the list, so scrub them locally before the PR. Bump `version` in
`.claude-plugin/plugin.json`, or nobody gets the change.
