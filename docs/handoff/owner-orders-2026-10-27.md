# TNGO: owner orders, 27 Oct 2026 02:24, with answers and prompts

The owner's seven orders, in order. Each has the facts first, then the prompt to paste.

---

## 5. The News order: who gave it

**The News section was never removed.** It is still in the code, on the Homepage (`app/homepage-view.tsx` line 213) and at /news. What happened:

| When | Who | What |
|---|---|---|
| 19 Oct 14:49 | **Claude (this chat)**, commit `1e686ddd` in docs/BUILD-PLAN.md | Wrote "Hidden when empty" for the homepage News block. Nobody gave that order. Claude made it up. |
| 23 Oct 14:16 | **Claude (this chat)**, commit `c0b6ec7f` in docs/RELEASE-RUNBOOK.md | Wrote "Sections with no content are hidden" into Dot's checklist. Same thing. |
| 27 Oct 02:06 | **Claude, TNGO-TV session** `01Won7VLHCq5opkNfVEwPbms`, commits `5b0a464f` and `9fceea63` on #94 | Deleted the one layout-sample News article and the script that stored it (migration 0143). It acted on the "no sample content" rule that Claude (this chat) wrote into the beta rules. |

Both hide rules come from Claude in this chat. They are removed in Prompt B.

---

## 1. Every numbered PR: where it went

**#94** (`claude/beta-batch`) is the single merge that carries the night's work into the integration branch. Nothing from the night is merged yet.

| PR | Thread | Branch | Where it is now |
|---|---|---|---|
| #30 | T4-A App base | codex/app | Inside #94 |
| #58 | Next 16.4.3 security fix | claude/next-16-4-3 | Already merged into integration (25 Oct) |
| #59 | Deploy error annotations | claude/deploy-annotations | Already merged into integration |
| #60 | Stale-edge retry | claude/attest-stale-retry | Already merged into integration |
| #61 | T1-A Beta gate | t1/a-beta-gate | Inside #94. **Beta gate is deleted in Prompt B** |
| #62 | T3-A Academy D1 | t3/a-d1-academy | Inside #94 |
| #63 | T2-A Brand Studio upload | t2/a-brand-studio | Inside #94 |
| #64 | T3-B Academy D1 adapter | t3/b-d1-adapter | Inside #94 |
| #65 | T2-B Publish and review | t2/b-publish-review | Inside #94 |
| #66 | T1-A2 1000 invitees | t1/a2-bulk-invites | Inside #94 |
| #67 | T3-C Course Studio | t3/c-d1-course-studio | Inside #94 |
| #68 | T1-B Emails | t1/b-email-templates | Inside #94 |
| #69 | T3-D Checkout + certificates | t3/d-d1-checkout | Inside #94 |
| #70 | T5-A Social, profiles, Stories | t5/a-social | Inside #94 |
| #71 | T1-C Feedback | t1/c-feedback | Inside #94 |
| #72 | T3-E Academy leads | t3/e-d1-leads | Inside #94 |
| #73 | T1-D Account | t1/d-account | Inside #94 |
| #74 | T3-F old ERP off by default | t3/f-erp-disabled | Inside #94. **Superseded: The old ERP is deleted in Prompt B** |
| #75 | T1-E PostHog funnel | t1/e-beta-funnel | Inside #94 |
| #76 | T5-B Moderation | t5/b-moderation | Inside #94 |
| #77 | T3-G old ERP removal guide | t3/g-erp-removal-guide | Inside #94 |
| #78 | T4-B App beta gate | t4/b-beta-gate | Inside #94. **App beta gate is deleted in Prompt B** |
| #79 | T3-H Player tools | t3/h-player-tools | Inside #94 |
| #80 | T1-F Access tests | t1/f-access-tests | Inside #94 |
| #81 | T4-C Android preview | t4/c-android-preview | Inside #94. No APK: see Prompt C |
| #82 | T4-D Maestro | t4/d-maestro | Inside #94. Never run: see Prompt C |
| #83 | T4-E Push | t4/e-push | Inside #94. A blocker note only, no code: see Prompt C |
| #84 | T4-F Offline | t4/f-offline | Inside #94. A blocker note only, no code: see Prompt C |
| #85 | T5-C Flare crop, Flip, icons | t5/c-polish | Inside #94 |
| #86 | T5-D Watch resume | t5/d-watch | Inside #94 |
| #87 | T4-G App readiness | t4/g-app-readiness | Inside #94 |
| #88 | T5-E Search | t5/e-search | Inside #94 |
| #89 | T5-F Acceptance tests | t5/f-acceptance | Inside #94 |
| #90 | T2-C Studio management | t2/c-studio-management | Inside #94 |
| #91 | T3-I Academy acceptance | t3/i-academy-acceptance | Inside #94 |
| #92 | T7 Reviewer's NO-GO report | t7/independent-review-20261027 | **Not in #94.** Docs only. Merge it as the record. |
| #93 | T2-D Creator onboarding | t2/d-creator-onboarding | Inside #94 |
| #95 | T2-E Creator Studio | t2/e-creator-studio | Inside #94 |
| #96 | T2-F Business Studio | t2/f-business-studio | Inside #94 |
| #97 | T2-G Captions | t2/g-captions | Inside #94 |
| #98 | T2-H Studio tests | t2/h-tests | **Not in #94.** Two test files. Add it to #94. |

### PROMPT A: merge (TNGO-TV/tngo-tv session)
```
Owner order, 27 Oct. MERGE NOW.
1. Merge #98 (t2/h-tests) into claude/beta-batch. Fix its tests if they fail.
2. Apply PROMPT B on claude/beta-batch (no gate, no test site, no demo, no old ERP, no hide-when-empty).
3. Get Verify green on #94. Fix every failing test. Don't skip any, and don't mark tests as todo.
4. Squash-merge #94 into claude/integrate-lanes-20261009. Merge #92 (review record, docs only).
5. Close #30 and #61–#91, #93, #95–#98 with the comment "Merged via #94". Delete their branches.
6. Release to tngo.tv with the release workflow (Dot approves). Then send the owner ONE message: tngo.tv, the SHA, and screenshots of every page at 390 and 1440.
No questions. If a test can't pass, fix the code, not the test.
```

---

## 4, 6 and 7. No beta gate, no test site, no demo, no old ERP

What exists now: a beta gate in 15 files (web and app), a separate test site (the test Worker, served at the old test domain and workers.dev), and the old ERP code in **610 files**. The app build also points at the old test domain.

### PROMPT B: platform clean-up (TNGO-TV/tngo-tv session, on claude/beta-batch, before the merge)
```
Owner order, 27 Oct. Do all of this on claude/beta-batch before #94 merges.

NO BETA GATE
- Delete lib/server/beta-gate.ts, lib/domain/beta.ts, app/beta, app/request-access, app/api/beta/*, mobile/src/beta-gate.tsx and their tests.
- Delete the beta gate switch from worker/index.ts and mobile/src/App.tsx.
- Keep invitations as ordinary invitations (/studio invites, emails) with no gate and no "beta" wording.
- Remove the words "beta", "test mode", "demo", "sample" and "layout test" from every screen, email and template.

NO TEST SITE
- tngo.tv is the only site. Remove the old test domain and the test Worker from every workflow, script, config, doc and the mobile app.
- mobile/eas.json: EXPO_PUBLIC_TNGO_API_ORIGIN becomes https://tngo.tv.
- Delete .github/workflows/deploy-cloudflare-test.yml and soak-journeys.yml, and every script that only serves the test site.
- release-production.yml runs on every push to claude/integrate-lanes-20261009: Verify, then Dot's approval, then backup, migrate, deploy to tngo.tv, browser check, automatic rollback. Keep the backup and rollback steps.
- Docs: rewrite docs/RELEASE-RUNBOOK.md for this flow. The old test domain appears nowhere.

NO DEMO
- No /demo, no sample or fake records, no "Layout test" edition, no invented copy, anywhere.
- Media placeholders are NOT demo. They stay, visible to everyone, at their exact Figma shape and size with their Figma label.

NO HIDING
- Delete every "hide when empty" rule. Remove `if (!placecards && !hasContent) return null` in app/home-sections/home-news-section.tsx and every other section that returns null when empty (featured-events.tsx, sponsor-lockup.tsx and any others). Empty sections show their Figma placeholders.
- Delete "Hidden when empty" from docs/BUILD-PLAN.md and "Sections with no content are hidden" from docs/RELEASE-RUNBOOK.md.
- News is never removed or hidden: Homepage News block, /news, and every News category.

THE OLD ERP DELETED. ALL OF IT, NOW
- Delete integrations/<erp>, integrations/<erp>-candidate, every lib/server/<erp>* file, every old ERP route under app/api, old ERP test files (tests/*<erp>*, test support), the old ERP scripts under scripts/, and every THE OLD ERP_* env var and secret reference.
- Shop, instructor bookings, creator settlements, enquiries/CRM export, sponsor billing: delete their old ERP calls. Where a screen depended only on the old ERP, delete the screen and every link to it, and list it in the PR under "Removed with the old ERP" for the owner.
- The owner's steps for closing the old ERP account are in the TNGO project (claude/erp-account-closing.md), not in the code.
- At the end, a search for the old ERP name returns nothing outside applied database migrations.

Report: the PR diff summary, the "Removed with the old ERP" list, and the banned-word search output (must be empty).
No questions.
```

---

## 2. The app: real blockers, and the build

The reviewer found:
- **No APK.** EAS said "Not logged in": there is no Expo account linked.
- **Maestro never ran** (no Android emulator).
- **Push and offline playback are blocker notes only.** No code was written.

Only the owner can create the Expo account. That is the single owner step. Everything else Codex builds.

### OWNER STEP (one step, 5 minutes)
1. Go to expo.dev and sign up with your TNGO email. Create an organisation named **tngo**.
2. Tell Claude "Expo done". Claude will then walk you through making an access token and saving it in GitHub (repo Settings → Secrets → `EXPO_TOKEN`). You never paste it into chat.

### PROMPT C: app build (Codex app thread)
```
TNGO app. Repo TNGO-TV/tngo-tv, base claude/integrate-lanes-20261009 after #94 merges. Folder mobile/.
Figma: TNGO TV OuJqkqHVlyF6IQvoGm5vuC, 11 App plus every phone frame. TNGO SOCIAL GmK6DCo7cOCda91drHKmGT. Every screen is Figma first: no screen without an approved frame.
1. API origin https://tngo.tv only. No the old test domain, no beta gate, no test site.
2. EAS: owner "tngo", project tngo-mobile, package tv.tngo.app. Builds run in GitHub Actions (mobile-preview.yml) with the EXPO_TOKEN secret. Android APK for internal distribution, then Play Store internal testing. iOS TestFlight once the owner adds Apple credentials.
3. Maestro journeys run in GitHub Actions on an Android emulator (reactivecircus/android-emulator-runner): open → brand page → play film; sign in → My learning → play lesson; create Flare. Video recordings attached to the PR.
4. Push notifications: implement Expo push. Register the device token to D1 on sign-in. Send on new film from a followed brand, comment reply, and course update. Owner settings to turn each on or off.
5. Offline: owned lessons download from signed Mux download renditions. Licence stored on the device, expiring after 30 days or when the enrolment ends. Downloads list in My learning.
6. Every phone screen matches its Figma frame exactly (see the Figma check rule).
Report: the APK install link, Maestro videos, and screenshots beside the Figma frames. No questions. "Blocked" is allowed only for something that needs the owner's account, stated in one line.
```

---

## 3. Figma first, for every page, with a zero-pixel check

### The rule
1. **No page is built until its Figma frame exists and the owner has approved it.**
2. Each page is built by one builder thread, to its frames.
3. A separate **checker** compares the built page with Figma at 390, 1440 and 1920.
4. **One pixel off: the branch is deleted, the builder thread is shut down, and a new thread starts that page from the frame again.**

### Pages and frames
| Page | Figma frames (TNGO TV unless marked) |
|---|---|
| Homepage | 77:457 desktop · 78:560 phone · 75:4246 TV |
| Brands | 54:53 + Device variants |
| Brand page | 55:306 · supply map 81:2287 |
| Channel (shared template) | 55:160 |
| Watch / Player | Watch TV 82:13426 + Watch & Player page: the Figma thread lists the rest |
| News: index, article, each category | Figma page 05 News: the Figma thread lists the frames |
| Calendar: list, event | Figma thread lists the frames |
| Academy | 132:3930 · 134:4179 · 134:4337 · 136:4451 · 138:4347 + 157:* · 183:12799 |
| Social: Feed, Flares, Profile, Stories, Comments, Report, Search | TNGO SOCIAL file |
| Sign in, Sign up, Onboarding | 08 Sign in & Onboarding |
| Creator home + onboarding | 04 Creator |
| Brand Studio, Creator Studio, Business Studio, Studio | 09 Studios |
| Account, Legal, 404, Search, Shop, Instructors, Advertise, Shooting sports | Figma thread lists them, or designs them first if missing |

### PROMPT D1: Figma thread (one thread)
```
TNGO Figma. Files: TNGO TV OuJqkqHVlyF6IQvoGm5vuC and TNGO SOCIAL GmK6DCo7cOCda91drHKmGT. Components ONLY from 00 Foundations 60:2. Never scale an instance; use the Device variants.
1. Make docs/figma/PAGE-MAP.md: every route in app/ → Figma page → frame IDs at phone 390 / desktop 1440 / TV 1920 → the sections in order.
2. Any route without all three frames: design them now, from the Foundations components. Every media slot is a placeholder at its exact shape and size with its label ("Film 16:9 · 1920×1080", "Story 9:16 · 1080×1920", "Flare 4:5 · 1080×1350", "Banner 2560×1440"). Every text block is a placeholder showing its length. No invented copy.
3. Put each new frame in a section named "FOR OWNER APPROVAL".
4. Report: the PAGE-MAP link and the list of frames waiting for approval. No questions.
```

### PROMPT D2: builder thread (one per page; fill in PAGE and FRAMES)
```
TNGO builder. PAGE: <page>. FRAMES: <ids from PAGE-MAP>. Repo TNGO-TV/tngo-tv, base claude/integrate-lanes-20261009. One branch, one PR.
- Build the page EXACTLY as the frames: same sections, same order, same components (60:2), same sizes, spacing, type and colours (app/globals.css tokens). Media and text placeholders as in Figma, visible to everyone.
- Delete every older version of this page, and every link, menu item, tile, redirect or search result that reaches it.
- Touch only this page's files. Anything else = rejected.
- Before submitting, run the checker script yourself: `npm run figma:check -- --page <page>`. It must report 0 differences.
- Report: the PR link, the checker output, and the screenshots beside the frames at 390, 1440 and 1920.
One pixel off = this branch is deleted and the page goes to a new thread. No questions. No "done" with an open item.
```

### PROMPT D3: checker thread (one thread; builds the check, then judges every PR)
```
TNGO Figma checker. You build the check, then you judge. You never fix pages.
1. Build `npm run figma:check -- --page <page>`:
   - Export each frame from Figma as PNG at 1× through the Figma API (FIGMA_TOKEN secret), plus each node's x, y, width and height.
   - Load the built page with Playwright at the frame's width (390, 1440 or 1920), with the same fonts loaded.
   - Geometry: every Figma node matched by data-figma-node="<id>" (builders add this attribute) must match x, y, width and height to 0 px.
   - Pixels: pixelmatch over the full page, threshold 0. Output a diff PNG.
   - Report: node · expected · actual, and the diff images. Exit 1 on any difference.
2. For every builder PR: run the check. 0 differences → approve. Anything else → comment "FAILED FIGMA CHECK", attach the diffs, close the PR, delete the branch, and tell the owner which page needs a new thread.
3. Put the check in verify.yml, so no PR merges with a Figma difference.
No questions.
```

---

## 7a. Academy: Figma first, then our own build plus open source

**The Academy in Figma must have** (Figma thread, PROMPT E):
- **Course sales page:** free intro video (≤2:00), outline with sections, instructor, price, reviews, "Watch intro" and "Start free lesson".
- **Learner course page:**
  - player with notes at a timestamp, resume, chapters, click-in-video questions, picture-in-picture
  - tabs: Outline · Course material · Downloads · Notes · Q&A
  - progress bar and certificate
- **Lesson types:** video, slides, document, download, quiz, interactive video.
- **Instructor Course Studio:**
  - outline builder (drag to reorder sections and lessons)
  - uploads
  - Free access box (intro ≤2:00, first lesson free, any lesson free)
  - slide builder, quiz builder, click-in-video editor, interactive screen, picture-in-picture
  - pricing, publish
- **Checkout** (Stripe Payment Element), **My learning**, **certificate PDF**.
- **No Stories on courses.** No brand-page layout.

**Open-source options checked:**

| Option | What it gives | Fit for TNGO |
|---|---|---|
| **H5P** (MIT licence) | Interactive video with click-in questions, slide presentations, quizzes, drag-and-drop, branching | **Best fit for the instructor tools.** It plugs into our own Academy instead of replacing it. Node.js server library: @lumieducation/h5p-server (GPL-3.0). |
| Moodle, Open edX, Canvas | Complete learning platforms | Heavy separate servers (PHP, Python or Ruby). Would replace our Academy, Figma and login. Not a fit. |
| Frappe LMS, ClassroomIO | Smaller complete platforms | Run on their own stacks (Frappe/Python; SvelteKit/Supabase). Same problem: a second platform beside TNGO. |

**DECIDED (owner, 27 Oct 02:34):** our own Academy plus H5P, styled to match TNGO exactly. Previously the recommendation: keep the Academy on TNGO's own database (built last night: courses, lessons, enrolment, progress, certificates, Stripe). Use **H5P** for slides, quizzes and click-in-video, so we don't hand-build those editors.

### PROMPT E: Academy (Figma thread first, then a builder thread)
```
TNGO Academy. FIGMA FIRST.
Part 1 (Figma thread): complete the Academy frames in TNGO TV OuJqkqHVlyF6IQvoGm5vuC at 390 / 1440 / 1920, from 60:2 components, covering every item below. Keep 132:3930, 134:4179, 134:4337, 136:4451, 138:4347, 157:* and 183:12799, and add what's missing:
- Sales page: free intro ≤2:00, outline, instructor, price, reviews, "Watch intro", "Start free lesson".
- Learner page:
  - player with notes at a timestamp, resume, chapters, click-in-video questions, picture-in-picture
  - tabs: Outline · Course material · Downloads · Notes · Q&A
  - progress, certificate
- Lesson types: video, slides, document, download, quiz, interactive video.
- Course Studio:
  - outline builder, uploads
  - Free access box (intro ≤2:00, first lesson free, any lesson free)
  - slide builder, quiz builder, click-in-video editor, interactive screen, picture-in-picture
  - pricing, publish
- Checkout, My learning, certificate.
NO Stories. NO brand-page layout. Put new frames under "FOR OWNER APPROVAL".

Part 2 (builder thread, after the owner approves): build to the frames on TNGO D1 (no old ERP).
- Use H5P (h5p-standalone player, MIT; @lumieducation/h5p-server for the editor) for slides (Course Presentation), quizzes (Question Set) and click-in-video (Interactive Video). Store H5P content in R2 and its results in D1 (quiz_attempts, lesson_progress).
- H5P MUST LOOK LIKE TNGO, NOT H5P (owner, 27 Oct):
  - The Figma thread designs every H5P screen first, learner and instructor (slide, quiz question, answer feedback, video question pop-up, results, every editor panel), from 60:2 components.
  - Theme H5P with one TNGO stylesheet loaded into every H5P frame (customCss / H5PIntegration). Use the app/globals.css tokens only: Plus Jakarta Sans, TNGO colours, buttons, radii, spacing, focus ring, and player controls as icons. Light theme for Academy.
  - Hide every H5P logo, "Reuse", "Embed", "Rights of use" and "H5P" mark, and every default H5P colour and icon.
  - The H5P editor sits inside Course Studio's layout and never opens as a separate H5P page.
  - Every H5P screen passes npm run figma:check with 0 differences, the same as every other page.
- Video stays on Mux with signed playback.
- Delete the old Academy and every link to it.
- Pass npm run figma:check with 0 differences on every Academy frame.
Report: the PR, the checker output, and the screenshots beside the frames. No questions.
```

---

## Order to run them
1. **Prompt B**, then **Prompt A** (TNGO-TV session): a clean merge, live on tngo.tv.
2. **D1** (Figma thread) and **D3** (checker) start straight away, in parallel.
3. **E Part 1** (Academy Figma) runs in the Figma thread.
4. **D2** builders, one per page, as frames are approved.
5. **Owner Expo step**, then **Prompt C** (app).
6. **The owner's team walks the ENTIRE site** on tngo.tv, with every placeholder showing, and plans the media and copy.
7. **Only then are brand pages built out**: brand media, brand content and brand onboarding.

**BRAND PAGES: OWNER ORDER, 27 Oct 02:36.** Until the owner says the team's walk is finished:
- No thread fills, populates or builds out any brand page.
- No brand media is uploaded or published.
- No brand is invited or onboarded to Brand Studio.
- Brand pages stay as their Figma layout with placeholders: /brands 54:53, brand page 55:306, channel 55:160. Brand-page builders (D2) only make the layout match Figma.
- Brand Studio upload code stays in place but is not opened to brands.

Sources: [H5P overview (MIT licence)](https://europeanpurpose.com/tool/h5p) · [@lumieducation/h5p-server README (GPL-3.0)](https://cdn.jsdelivr.net/npm/@lumieducation/h5p-server@10.0.4/README.md) · [ClassroomIO (fork of classroomio/classroomio)](https://github.com/git-git-hurrah/classroomio) · [Frappe Learning docs](https://docs.frappe.io/learning/introduction.md)
