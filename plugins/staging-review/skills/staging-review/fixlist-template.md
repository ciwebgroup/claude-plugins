# <Business> — staging fix list (reviewed <YYYY-MM-DD>)

Staging: <url> · <N> pages <· "No staging site yet, so it needs promoting before the client reviews.">
Checked against: <brief file> + <post-brief decisions: who, when>.

**Passed (nice work):** <what's right: facts, constraints honoured, mobile, links, sidebar>.

## Critical — lead forms
1. <only if a step-4 check fails (__PMS_CONFIG__ missing, unreadable form, or a submit helper with no endpoint): say what, how many pages, the fix>
- Test lead: <Viber to send one TEST lead per form and post where it was confirmed (PMS + client inbox)>

## Visible to the client now
<only if the client already has the link>

## Against the brief / removed services
1. **<short label>.** <exact site quote> (<page(s), count>). <What the brief says>. <What to do.>

## Client to confirm (not blocking — goes in the client's review message)
- <soft claims the client never confirmed, and placeholder content that needs their facts>

## Sidebar menus
- Service Areas: <present on X of Y city pages; shows A of B areas>
- Services in this city: <present on X of Y; examples of pages missing it>

## Placement + town
- <pages missing from homepage / mega menu / sitemap HTML+XML / parent sidebar; links via 301 or to drafts>
- <service-in-city / service-area pages whose H1, meta title or description lack the town>

## Mobile
- <page> overflows at 375px (<width>px): <offending element>. <All other pages fine.>

## Performance (mobile PageSpeed, median of 3 lab runs; bar is 90+, LCP ≤ 2.5s, TBT ≤ 200ms, CLS ≤ 0.1)
- <page>: <score> (LCP <s>, TBT <ms>, CLS <n>). Cause: <LCP element / blocking script / font shift>. <Fix.> Done when: 90+ on `pagespeed.sh`.

## Copy / spelling
- <grouped, with page counts>

## Technical
- <canonicals, old-domain links, hot-linked images, duplicates, schema>

## Launch readiness (doesn't hold the client link; blocks go-live)
Each item names an owner and a "done when".
- **Call tracking:** <yes, WhatConverts profile <id> / none, <reason>>. With none, skip the WhatConverts and swap parts below.
- **Test lead:** <Viber's TEST lead per form: stored in PMS? in the client's inbox? / not sent yet>. WhatConverts confirmation re-checked after launch (only if the client has call tracking).
- **Phone numbers:** <with tracking: numbers on the site NOT SWAPPED by call tracking, with page counts / without: any page not showing the one correct office number>; Google listing shows <tracking line / raw number>; <booking buttons whose leads reach neither WhatConverts nor GA4>.
- **Legacy URLs:** <N> old addresses checked: <a> x 404, <b> x generic (land on a hub), <c> x chain. Sample: <old -> current -> should be>. Full TSV in the next comment.
- **First visit on a phone:** <call button covered by the cookie banner / chat invite on <pages>; no sticky call bar>.
- **GA4 + Search Console:** <key events for calls and forms set? Search Console verified and API access granted?>
- **Build:** staging serves <commit>; client branch head is <commit>.
- <pages scoring just over 90 on staging: re-measure mobile PageSpeed after go-live, once tracking scripts are on>
