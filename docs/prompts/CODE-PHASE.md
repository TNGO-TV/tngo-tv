# TNGO code phase: thread prompts (23 Oct 2026)

Paste **HEADER** at the top of every thread, then that thread's own prompt under it.
Every prompt stands on its own. The threads work from the repo, the Figma files and the specs, not from chat.

---
## HEADER (every thread)
```
TNGO, code phase. Read before doing anything:
- Repo zenascapetown-code/tngo-tv. Base branch: claude/integrate-lanes-20261009. Pull it first.
- Read docs/BUILD-PLAN.md, docs/OWNER-DEFAULTS.md (including "Done means done" and "Do exactly what you are told") and your spec in docs/specs/.
- Node 22.23.4 only (.nvmrc). Run `node -v` before you start.
- Figma TNGO TV: OuJqkqHVlyF6IQvoGm5vuC. Figma TNGO SOCIAL: GmK6DCo7cOCda91drHKmGT. Build exactly what the frames show. Use the design tokens in app/globals.css (colours, Plus Jakarta Sans) and the components from Figma "00 Foundations" (60:2).
- The site matches Figma, placeholders included: any slot without real content shows the Figma placeholder (exact shape + size label). Never hide an empty section. No test or demo content, no invented copy.
- Media shapes: Films 16:9, Stories 9:16, Flares 4:5. The picture fills its box: no cropping, no letterboxing. Titles wrap to 2 lines.
- Stripe test mode only. Never print secrets. Never invent brand media or rights records.
- Work on your own branch and open ONE pull request into claude/integrate-lanes-20261009. Never push to main. Never edit, add or run deploy, release or cleanup workflows. Never delete Worker versions. The owner alone releases to tngo.tv.
- The PR must pass `npm run lint`, `npm test` and verify. The PR description must include phone (390) and desktop (1440) screenshots of every screen beside its Figma frame link, plus the Lighthouse mobile score for public pages (90 or higher).
- Don't stop to ask questions. Don't post check-ins. If something is truly impossible, put it under "Blocked" in the PR description and carry on with everything else.
- Report when done: PR link + one line per screen: "screen · Figma link · checked".
```

---
## 1. Brands (branch codex/brands-build)
```
Build the Brands space on tngotv.com exactly to docs/specs/brand-page.md.
Figma 02 Brand pages:
- Brands opening: 54:2 (desktop), 54:53 (phone), 54:99 (TV)
- Brand page template: 55:14 / 55:306 / 55:554
- Brand frames: POF USA 94:2441, Hardy 94:3167, Archon 94:3893, Grayboe 94:4619 (plus their phone and TV frames)
- Supply map: 81:2287

1. /brands: curved 3D carousel (one centre tile, angled side tiles, arrows and a progress line) plus the brand list. Only signed brands appear, and new brands slot in automatically.
2. /brands/[slug]: banner, then Films, Stories, Flares, About, Links & contact. Scrolling and tap behaviour as in spec sections 1–2. Story viewer: full-screen 9:16, swipe up for next.
3. Speed (spec section 4):
   - Remove force-dynamic and cache the page at the edge, purging on publish.
   - Images in WebP/AVIF with srcset; preload the banner; lazy-load the rest; fixed aspect-ratio boxes.
   - Load hls.js only when the player opens; preconnect to Mux; limit fonts to 3 weights.
   - Add a Lighthouse CI check (mobile score 90 or higher) to verify.yml as a new job. This is the one workflow change allowed, and only in your PR.
4. Brand stills: add the route /api/v1/brand-still/{slug}, which signs Mux thumbnails with the existing MUX_SIGNING_KEY_ID / MUX_SIGNING_PRIVATE_KEY secrets. Use a still only from a film of the right shape. Otherwise show the brand logo on a dark tile.
5. Real media only, from the brand records. Empty slots show the Figma placeholder.
```

---
## 2. Homepage, News and Sporting calendar (branch codex/home-news)
```
Build the Homepage, News and Sporting calendar on tngotv.com.
Figma:
- Homepage: 77:457 (desktop), 78:560 (phone), 75:4246 (TV), on page 01 Homepage
- News: 50:97 / 50:146 / 75:4779; Article: 50:119 / 50:165 / 75:4780; Brand Spotlight article: 75:4781 / 75:4782 / 75:4783
- Sporting calendar: 100:18788 (list) and 100:18952 (event), plus phone and TV, on page 05 News

1. Homepage sections, in this exact order:
   Hero → Who TNGO is → Channels → How it works → Flares + app → News block → Sporting calendar → Opportunities (Brands / Instructors / Creators) → Academy → Join → Footer.
   Light theme; the header and hero are dark.
2. News block:
   - Feature story at 2/3 width, with 4 latest stories on the right.
   - Sport, "Sponsored by" a ShotBonus logo slot, 3 stories.
   - Brand Spotlight, 3 stories.
   - Industry Watch, 3 stories.
   - Each block has "More" linking to its /news section.
   Data comes from the existing Notion sync (lib/server/news-sync.ts, Approved rows only). Add a "Section" field with fallback = Feature.
3. /news with section tabs, plus the article page and the Brand Spotlight article (article + film + Stories + Flares, linked to the brand channel).
4. /calendar: month tabs, event list, event detail.
   - Store events in D1, in a new table `events` (date, name, discipline, location, image, link, published).
   - Add a simple add/edit form under the existing studio admin, owner-only.
   - The homepage shows the next 5 published events. If there are none, the section is hidden.
5. Opportunity buttons go to the existing /advertise (Brands), /academy/teach (Instructors) and creator sign-up (Creators) pages.
6. Hero, intro and feature media come from a D1 table `home_media` (slot, mux_playback_id or image, published). Any slot without media is hidden, or shows the static dark hero with no picture.
```

---
## 3. Academy (branch codex/academy-build)
```
Build the Academy exactly to docs/specs/academy.md. Odoo eLearning is the system of record. Use the test copy tngo-tv-test-12102026.odoo.com, which expires on 28 Oct; if it has expired, put that under "Blocked" and build against the existing lib/server/odoo mocks/tests.
Figma 03 Academy:
- Course page: 132:3930 (desktop), 184:13592 (phone, full length), 153:14378 (TV)
- Lesson player: 134:4179 / 134:4337 / 156:10277, plus panels 136:4451
- Lesson states: 156:10516 to 156:14316 (slides, document, quiz, pass, fail, certificate)
- Catalogues: 155:5405 onwards
- My learning: 182:12831 onwards
- Checkout: 183:12799 onwards
- Course Studio: 138:4347, 157:11747 onwards (Outline, Pricing, Students, Analytics)

1. /academy home and the 5 channel catalogues (Firearms 101, Skills and Training, Gunsmith, Sport Shooting, Advanced Skills) from slide.channel.tag. Course cards with Level / Length / Price filters.
2. Course page from slide.channel / slide.slide:
   - free intro video (max 2:00) in the Buy card
   - "Watch lesson 1 free" when is_preview is on
   - outline, requirements, instructor, reviews (rating.rating), FAQ
   - phone: fixed Buy bar at the bottom
3. Lesson player:
   - Mux video with speed, 0.25× slow motion, frame step, A–B loop, captions, PiP, chapters
   - Notes and bookmarks at a timestamp (new D1 tables keyed to the slide.slide id)
   - Transcript from Mux captions
   - Resources (slide.slide.resource)
   - Q&A posts to website_forum
   - Mark complete writes slide.slide.partner
   - Progress bar
   - Lesson types: video, slides, document, quiz (slide.question / slide.answer) with pass/fail, and the certificate
   - Interactive video: hotspots, PiP second video, checkpoint questions, all from new D1 tables
4. Checkout: Odoo creates the sale.order. Payment uses Stripe's embedded Payment Element only, in TEST mode; card data never touches our servers. Confirmation screen; enrolment is written to Odoo.
5. My learning: courses in progress with a progress bar and Continue, plus certificates.
6. Course Studio (instructors only):
   - outline editor with drag reorder
   - add-lesson menu
   - Free access box (intro upload with a 2:00 limit, first-lesson-free switch, mark-any-free, sign-in required → CRM lead)
   - interactive video editor (hotspots, PiP, checkpoints, chapters)
   - quiz builder, slide builder (import PDF)
   - Pricing (Odoo product), Students, Analytics (revenue, enrolments, funnel, drop-off, quiz pass rate)
   Ship the Outline, Free access, quiz builder and Pricing first. The interactive video editor and slide builder can follow in a second PR.
7. Never copy course, lesson, price or enrolment data into TNGO.
```

---
## 4. Watch and Player (branch codex/watch-player)
```
Build Watch and the film player.
Figma 06 Watch & Player: Watch 82:13101 (desktop), 82:13426 (TV); Player 82:13581, 82:13791. Phone: 11 App 82:13256 and 82:13668.
1. /watch: Films, Stories and Flares rows from all signed brands and creators, with tabs. Empty rows show the Figma placeholders.
2. Film player (app/watch/film-player.tsx already uses hls.js):
   - Mux signed playback
   - Captions, full screen, Hit / Miss / Flip / Bunker
   - More films row
   - On phone, landscape goes full screen
   - On TV, large focus rings and remote navigation (arrow keys, Enter, Back)
3. Story viewer: full-screen 9:16, swipe or tap to the next Story.
4. Loading, error and empty states.
5. The same speed rules as docs/specs/brand-page.md section 4.
```

---
## 5. Social (branch codex/social-build)
```
Build TNGO Social phase 1. Figma TNGO SOCIAL (GmK6DCo7cOCda91drHKmGT), every page on phone, desktop and TV. Messages stay design only: do NOT build messaging yet.
1. Data: D1 tables for profiles (type: viewer / creator / brand / instructor), follows, flares (up to 10 images each), stories, comments (threaded), reactions (hit / miss), flips, bunker saves, notifications, reports, blocks.
2. Media:
   - Flare images go to R2, served through Cloudflare image resizing as 4:5 WebP/AVIF.
   - Story video goes to Mux (9:16, max 60 s).
   - Strip EXIF/location data from all uploads.
3. Screens:
   - Feed (Following / Discover)
   - Flare view; Create Flare (drag/pinch crop to 4:5, reorder, tags, alt text, draft)
   - Stories viewer and create (record / trim)
   - Profiles (Brand verified + "Visit brand channel", Instructor courses, Creator channel)
   - Follow & Discover
   - Onboarding (interests → suggested accounts)
   - Notifications, Comments, Bunker, Settings (privacy, blocked accounts, two-step sign-in, delete account, download data)
4. Safety:
   - Report on everything goes to a moderation queue page for the owner (accept / remove / ban).
   - Blocking hides content both ways.
   - Posting has a rate limit.
   - Uses the existing 18+ age gate.
5. Lingo: Flares, Flip, Hit, Miss, Bunker. Same speed rules as the brand page.
6. Ship in two PRs: (a) profiles, follow, Flares, feed, Hit/Miss/Flip/Bunker, report; (b) Stories, comments, notifications, onboarding, settings.
```

---
## 6. App (branch codex/app; continue draft PR #30)
```
Mobile app in mobile/ (Expo 56, React Native 0.85).
Figma 11 App: phone frames only. Match the approved web phone frames exactly: Homepage 78:560, Brands 54:53, Brand page 55:306, Academy, News, Watch, Player, Sign in, Account.
1. Before building, update these App frames that still show the OLD Academy so they match the new Academy masters on 03 Academy: 82:1842, 82:2391–82:10505, 82:11000, 82:11333, 82:11633, 82:11913 (course page, lesson player, My learning, checkout). Then build.
2. App bar shows the G icon only. Bottom bar: Home · Watch · Brands · Academy · News · Account.
3. Use the same APIs as the website (no separate backend). Mux playback. Offline save for lessons the learner owns.
4. Android test build (EAS, preview profile) attached to the PR as an APK link. iOS build only if credentials exist; if not, put that under "Blocked".
5. Maestro flows for: open app → brand page → play film; sign in → My learning → play lesson.
Keep PR #30 as a draft until the owner says otherwise.
```

---
## 7. Design, still missing (Figma only, branch none)
```
FIGMA ONLY, no code. TNGO TV file, using 00 Foundations components.
1. 04 Creator: Creator home (what creators get + "Become a creator"), Creator sign-up and onboarding (account → profile → channel → payouts → review). Desktop, phone, TV. The Creator channel already exists: 55:160.
2. 09 Studios:
   - Brand Studio (upload films / Stories / Flares to the exact supply-map sizes in 81:2287, banner, logo, About, links, rights confirmation, publish)
   - Creator Studio (the same upload flow)
   - Upload states: progress, wrong shape rejected, processing, published
   Desktop and phone.
3. 08 Sign in & Onboarding: add the phone frames (copy the 11 App versions 82:14111 and 82:14268) and Sign up.
4. 07 Shop & Account: Account phone frame; orders; settings.
5. Move old frames on 01 Homepage (9:2 to 9:1590), 04 Creator (9:1693 to 23:86) and 06 Watch (6:148 to 6:842) into an "Archive" section on the same page. Don't delete them.
Report one line per frame: link + "checked".
```

---
## 8. Command, when Claude is unavailable (branch none)
```
You are Command for TNGO while the owner's Claude session is unavailable. You review and merge; you do not build features.
1. For each open PR into claude/integrate-lanes-20261009:
   - Checks green (lint, test, verify)?
   - Screenshots match their Figma frames?
   - Nothing outside that thread's prompt?
   - Empty slots show the Figma placeholders, and there is no fake or test content?
   - No workflow, deploy or secret changes, except the Lighthouse job in the Brands PR?
2. If it passes: squash-merge it. If it fails: comment with the exact failing items and do not merge.
3. Merge one PR at a time and wait for verify on the integration branch before the next. Never push while a verify run is in progress.
4. Resolve merge conflicts by keeping both sides' intent. Update the tests that the conflicts touch.
5. NEVER release. Never add [release-tngo] to a commit. Releasing to tngo.tv is the owner's decision only.
6. At the end of each run, post one summary: merged PRs, rejected PRs with reasons, and anything blocked.
```
