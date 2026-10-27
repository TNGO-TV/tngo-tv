# TNGO night run: 6 build threads + 1 independent reviewer (26–27 Oct 2026)

The owner sleeps for about 4 hours. The threads work unattended. When the owner wakes up, the reviewer's report says GO or NO-GO, and Dot releases to tngo.tv with docs/RELEASE-RUNBOOK.md.

Start all 7 threads at once. Paste **HEADER** first, then the thread's own prompt.

---
## HEADER (all 7 threads)
```
TNGO NIGHT RUN: an invite-only beta on tngo.tv tomorrow. The owner is asleep and nobody will answer questions. Work for the full ~4 hours.
RULES
- Repo zenascapetown-code/tngo-tv, base branch claude/integrate-lanes-20261009. Pull it before each package, and rebase your branch on it before opening each PR.
- Read docs/BUILD-PLAN.md, docs/OWNER-DEFAULTS.md (including "Done means done" and "Do exactly what you are told"), docs/specs/*.md and this file (docs/prompts/NIGHT-RUN.md).
- Node 22.23.4. Figma TNGO TV OuJqkqHVlyF6IQvoGm5vuC, TNGO SOCIAL GmK6DCo7cOCda91drHKmGT. Build what the frames show, using the 00 Foundations components (60:2) and the app/globals.css tokens.
- The site matches Figma section for section. Never hide an empty section (see NO DEMO for how empty slots look). No invented copy. Where words are needed and none are given, use a short neutral label marked OWNER TO CONFIRM in the PR.
- NO DEMO, ANYWHERE (owner, 26 Oct): 1000 real people are invited. Nothing may look like a demo or a test to them.
  - No demo pages or links, no "test", "sample", "example", "lorem" or seeded/fake records, no test names.
  - TNGO itself never shows a "test mode" message.
  - Empty slots: invitees see a clean branded empty tile (dark panel + small TNGO mark, the exact shape, no size label, no "placeholder" text). The Figma size label and upload control show ONLY to the owner/staff in edit mode.
- Media: Films 16:9, Stories 9:16, Flares 4:5. Fill the box, never crop automatically, never letterbox.
- Stripe TEST mode only. Never print secrets. Never invent brand media or rights.
- NEVER add custom fields, models, automations or modules to Odoo. The owner is billed per line of custom Odoo code.
- Never edit, add or run deploy, release or cleanup workflows. Never delete Worker versions. Never touch production or secrets. Only the owner or Dot release.
- Working on the Boston VPS (ammosync-us-boston) is ALLOWED inside your own workspace folder (e.g. /srv/ammosync/workspaces/tngo-night-t<N>): clone, build, test, commit, push. Never change the server itself: no system packages, services, cron, firewall, nginx, other folders, the production backup folder, or anything belonging to AmmoSync/LOKD.
- New D1 migrations use ONLY your thread's number range (given in your prompt), so threads never collide.
- Stay inside the files and areas of your prompt. If you need a change in another thread's area, write it under "Needs from thread N" in your PR. Don't do it yourself.
HOW TO WORK
- Your prompt is a list of PACKAGES in priority order. Do them in order.
- One PR per package, into the base branch. Title: "T<thread>-<letter>: <name>". Open it as a draft early, push often, and mark it Ready when the package passes lint + tests + verify and has 390 / 1440 screenshots beside its Figma links.
- As soon as a package is Ready, start the next one. Don't wait for review or merge. The reviewer thread merges.
- If the reviewer comments "CHANGES:" on one of your PRs, fix that first, then carry on.
- If something is truly impossible, write it under "Blocked" in the PR and move to the next package.
- No questions, no check-ins, no progress essays.
- When every package is done, or about 4 hours have passed, post one final line per PR: "T<n>-<letter> · PR link · Ready / Blocked (reason)".
```

---
## THREAD 1: Access, accounts and email (migrations 0100–0109, branch prefix t1/)
```
A. Invite-only beta gate
   - /studio/beta (owner only):
     - add or paste emails, with a role each: Viewer, Brand (pick the brand record), Creator or Instructor
     - send, resend, revoke
     - status list: invited / accepted / expired
   - D1 tables beta_invites (token hash, single use, expires after 14 days) and beta_waitlist.
   - Reuse the patterns in app/studio/brand-access and app/api/brand-studio/invitations. No second invite system.
   - Invite link → Sign up (Figma 08) → role onboarding:
     - Brand → Brand Studio
     - Creator → Creator onboarding (04)
     - Instructor → Teach on TNGO onboarding
     - Viewer → interests (Social onboarding)
     The role is set server-side only.
   - Gate: env BETA_GATE=on|off, default on.
     - Signed-out visitors without a valid invite get "Request access" (email + role) → D1 + an email to the owner.
     - /legal/* and the age gate stay public.
     - Owner and staff always allowed.
A2. 1000 invitees
   - CSV import (email, role, brand) with a preview and duplicate check.
   - Send through a throttled queue that stays inside the SES sending quota (read it with GetSendQuota using the existing credentials).
   - Progress shown in /studio/beta.
   - If SES is still in sandbox mode, or the quota is under 1000 a day, write that under "Blocked" with the exact owner action (request SES production access) and keep the queue ready.
   - Bounces and complaints mark the invite as failed.
B. Emails (existing SES sender), one template file per email, wording marked OWNER TO CONFIRM:
   invite, welcome, email verification (if not Clerk's), course receipt, upload published, upload needs changes, feedback received.
   Plain layout, TNGO logo, one button.
C. Feedback
   - A "Feedback" button on every page for signed-in users: message + optional screenshot to R2.
   - Saved to D1 beta_feedback (user, role, URL, width, message).
   - /studio/beta/feedback list, with filters by role and status (new / seen / fixed).
D. Account (Figma 07 Shop & Account + Social 09 Settings)
   - /account: profile, email, password via Clerk, two-step sign-in, notification preferences, privacy (public / private profile), blocked accounts, download my data (JSON zip), delete account (soft delete + Clerk delete + 30-day purge job documented).
   - Phone, desktop, TV.
E. PostHog (anonymous, US) funnel: invite_sent → invite_accepted → signup_completed → onboarding_completed → first_play / first_flare / first_enrol → feedback_sent. Add a /studio/beta dashboard card with these counts from D1.
F. Tests:
   - invite single-use and expiry
   - role can't be changed through the URL
   - gate on/off
   - revoked invite fails
   - waitlist rate-limited
   - delete account removes personal data
```

---
## THREAD 2: Brand Studio and Creator Studio (migrations 0110–0119, branch prefix t2/)
```
Figma: 09 Studios, 04 Creator, supply map 81:2287 (02 Brand pages). Extend the existing app/brand-studio. Don't replace it.
A. Brand Studio upload, exactly to the supply map:
   - banner: 2560×1440 for desktop, 1080×1920 for phone
   - mark: 1200×1200
   - white logo: 1800×600 PNG
   - Films 16:9, Stories 9:16 (max 3 min), Flares 4:5
   - About: max 600 characters
   - links: website, email, shop, socials
   - rights confirmation, required before publishing
   Shape and size check: anything else shows the "Wrong shape rejected" state with the required size. Never crop automatically.
   Video goes to Mux (signed), images to R2. States: uploading → processing → ready → published.
B. Publish and review
   - New media goes to the existing /studio/media-review queue: approve, or request changes with a note.
   - Brands marked "trusted" (a new switch on the brand record) skip review.
   - Publishing updates /brands/[slug] and the Brands carousel at once (edge purge from #35). The real media replaces each placeholder.
   - Emails "upload published" and "needs changes" (templates from thread 1 if merged; otherwise a plain fallback, swapped later).
C. Brand Studio management
   - edit titles and 1-line labels
   - reorder Films / Stories / Flares by drag
   - unpublish, delete
   - choose which film the brand-page Play button opens
   - per-item view count (from the existing analytics)
D. Creator: Creator home, sign-up and onboarding (Profile → Channel → Payouts details form only, no live payouts, no Odoo → Review), from Figma 04. Phone, desktop, TV.
E. Creator Studio: the same upload / review / manage flow as Brand Studio, onto the creator channel (shared template 55:160).
F. Business channel (55:233 template): the same flow, behind the existing business records.
G. Captions: upload a .vtt per film, or request Mux auto-captions. Shown in the player.
H. Tests:
   - wrong shape rejected
   - rights required
   - unpublished never public
   - brand A can't touch brand B
   - review queue approve / reject
   - edge purge called on publish
```

---
## THREAD 3: Academy on TNGO's own database, off Odoo (migrations 0120–0139, branch prefix t3/)
```
The owner is leaving Odoo, which bills for API use and per line of custom code. Every Academy screen and Figma frame stays the same. Only the data source changes.
A. D1 tables:
   courses, course_channels (5), course_sections, lessons (video / slides / document / quiz / download, is_free, sequence, duration), lesson_resources, quizzes, quiz_questions, quiz_answers, enrolments, lesson_progress, quiz_attempts, certificates, course_reviews, course_leads.
   Re-key the existing notes / resume / annotation / interaction tables to the new lesson ids.
B. Write an adapter with the SAME interface as lib/server/odoo-academy-adapter, and switch every Academy read and write to it. Remove the Odoo calls from the Academy paths.
C. Course Studio (Figma 03 Academy 138:4347, 157:*) writes to D1:
   - outline with drag reorder
   - add lesson: video (Mux), slides (PDF → slide images), document, download, quiz
   - Free access box: intro max 2:00 enforced, first lesson free, mark any free, sign-in for free
   - quiz builder: single choice, multiple choice, true/false, steps in order; pass mark; attempts
   - pricing in USD
   - publish / unpublish
D. Buying: Stripe Checkout Session ui_mode=elements, TEST mode, through the existing stripe-academy webhook → enrolment in D1. Free courses enrol on click. My learning, progress, Continue, certificate PDF on completion, reviews after completion.
E. Leads (free-lesson sign-ins, Teach on TNGO applications, enquiries) go to D1 + an SES email to the owner + a /studio/leads list.
F. Shop, instructor bookings and creator settlements still use Odoo: put them behind ODOO_ENABLED=false (the default) and hide their buttons when off. Keep the code.
G. docs/odoo-removal.md:
   - every x_tngo_* / x_mux_* field, model and automation the code ever created in Odoo
   - the exact deletion steps in Odoo (Settings → Technical)
   - how to downgrade the Odoo plan afterwards
   Update docs/specs/academy.md: "TNGO D1 is the system of record; Odoo removed."
H. Interactive player extras, if time allows: notes at timestamp, bookmarks, transcript from Mux captions, chapters, A–B loop, 0.25× slow motion. Store in D1 keyed to lesson id.
I. Tests:
   - enrol (free and paid via a Stripe test webhook)
   - progress
   - quiz pass / fail / attempts
   - certificate
   - free-lesson rules
   - intro over 2:00 rejected
   - zero Odoo network calls when ODOO_ENABLED=false
```

---
## THREAD 4: App, Android beta (no migrations, branch codex/app = PR #30, then t4/)
```
A. Bring PR #30 up to date with the base branch and resolve all conflicts. Then match the phone frames:
   - 11 App
   - the new Academy phone masters (03 Academy)
   - Homepage 78:560
   - Brands 54:53, Brand page 55:306
   - Watch / Player
   - Sign in / Sign up (08)
   - Social Feed, Flares and Profile (SOCIAL file)
B. Beta gate in the app: invite links open the app (deep link) when it's installed. Otherwise the user signs up on the web and then signs in on the app. Uses thread 1's API; until it's merged, code against the documented contract in thread 1's PR.
C. EAS preview build, internal distribution:
   - APK install link in the PR
   - docs/beta-app-install.md: 4 plain steps to install on Android
   - iOS TestFlight only if Apple credentials already exist in EAS; otherwise "Blocked"
D. Maestro flows on the Android emulator, with results in the PR:
   - open → brand page → play film
   - sign in → My learning → play lesson
   - create a Flare (4:5 crop, caption, publish)
   - feedback button
E. Push notifications (Expo): new follower, comment reply, upload published, course receipt. Respect the notification preferences from thread 1.
F. Offline: save a lesson the learner owns for offline play (Mux download where allowed). Show a "Downloads" list.
G. Mark PR #30 Ready. The owner has approved the beta build.
```

---
## THREAD 5: Social, Watch and Search (migrations 0140–0149, branch prefix t5/)
```
A. Social, live data end to end (SOCIAL file, every page, phone / desktop / TV):
   - feed (Following / Discover)
   - Create Flare (drag / pinch crop to 4:5, up to 10 images, reorder, tags, alt text, draft)
   - Flare view; Hit / Miss / Flip / Bunker
   - threaded comments with report and delete
   - Stories (record / trim, 9:16, Viewed by)
   - notifications
   - follow / unfollow
   - profiles (Brand verified + channel link, Instructor courses, Creator channel)
   - onboarding interests
   Fix anything not wired to real D1 data. Messages stay design-only: no messaging backend.
B. Moderation:
   - every report goes to /studio/social-moderation (exists): remove, warn, ban
   - blocking hides content both ways
   - posting rate limit
   - EXIF / location stripped from uploads
   - age gate respected
C. The three polish items:
   - Create Flare: drag/pinch crop, fixed bottom bar
   - Flip as a bottom sheet / pop-up
   - the lime round + New Flare icon
D. Watch + Player (06):
   - TV remote navigation (arrow keys, Enter, Back, visible focus)
   - Story viewer swipe / tap
   - captions
   - "More films"
   - Hit / Miss / Flip / Bunker on films
   - continue watching row from progress
E. Search:
   - the header search icon opens a /search page (Foundations components)
   - results tabs: All, Brands, Films, Stories, Flares, Courses, News, People
   - D1 full-text (FTS5) index updated on publish
   - phone, desktop, TV
F. Tests:
   - feed ordering
   - report → queue
   - block both ways
   - rate limit
   - search returns only published, permitted items
   - TV focus order
```

---
## THREAD 6: Owner edit mode, content, SEO, security and speed (migrations 0150–0159, branch prefix t6/)
```
The owner wants to walk the site and fill in copy and images in place. This thread builds that, plus the hardening for a public beta.
0. DO THIS FIRST: demo purge (one PR, T6-0)
   - Delete the /demo routes (/demo, /demo/brand and the rest), the demo tours and every link to them. Remove demo or test seed data from anything that runs against production.
   - Grep every user-facing string and seeded record for demo | test | sample | example | lorem | dummy | fake | placeholder | "coming soon", and remove or replace each one with the owner's real label or a neutral label marked OWNER TO CONFIRM. Remove the old "TNGO Test" courses.
   - Placeholders: change the shared Placecard / SlotMedia so the public sees the clean branded empty tile (dark panel + small TNGO mark, exact shape, no size label). The size label and the upload control show ONLY in owner edit mode (package A).
   - Remove any "test mode" text TNGO itself renders.
   - Leave the release workflow's demo-tours check alone (you can't edit workflows). List it in the PR for the reviewer.
A. Owner edit mode
   - For the owner and staff only: an "Edit" switch in the header.
   - While on, every placeholder and every text slot on Homepage, News landing, Calendar, Academy home and the Brands opening can be edited in place:
     - click an image or video placeholder → upload (exact shape enforced, Mux / R2)
     - click a text slot → type
     - Save / Cancel
   - Stored in D1 site_content (page, slot id, kind, value, updated_by, updated_at), with the previous version kept for undo.
   - Published straight away, with edge purge.
   - Each slot id matches its Figma layer name, so content maps 1:1.
B. Content lists in Studio:
   - /studio/homepage: every slot with its status (empty / filled)
   - /studio/calendar: events CRUD (existing table)
   - /studio/news: section override per story (Feature / Sport / Brand Spotlight / Industry Watch), on top of the Notion sync
C. SEO and beta privacy:
   - While BETA_GATE=on: robots noindex everywhere, sitemap off.
   - Proper titles, descriptions and Open Graph images per page, ready for launch.
   - Designed 404 and 500 pages from the Foundations components.
D. Security:
   - response headers (CSP with nonce, HSTS, frame-ancestors, referrer, permissions)
   - rate limits on sign-up, waitlist, feedback, comments, uploads
   - upload type and size checks
   - npm audit --omit=dev at 0 high/critical
   - make sure no secret ever reaches the client bundle (add a test)
E. Speed:
   - Lighthouse mobile 90 or higher on Homepage, /brands, a brand page, /academy, a course page, /watch, /news
   - fix what fails (images, fonts, JS split)
   - extend the existing Brands Lighthouse job's page list in a NEW script only (don't edit workflows); the reviewer wires it in if needed
E2. Load: a k6 script (scripts/load/beta-1000.js) for 1000 signed-in users browsing Homepage → brand page → film start → course page over 10 minutes, run against the TEST site only. Fix the slowest server routes (cache headers, D1 indexes). Put the p95 results in the PR. Never point it at tngo.tv.
F. Accessibility (WCAG AA):
   - contrast
   - focus rings
   - alt text from the alt fields
   - labels on all inputs
   - keyboard paths for header, carousel, player and dialogs
G. Tests:
   - edit mode is invisible to non-owners
   - content round-trip + undo
   - noindex while gated
   - headers present
   - rate limits
```

---
## THREAD 7: Independent reviewer (no build work of your own, no migrations)
```
You are the INDEPENDENT REVIEWER for the night run. You did not write any of this code. Don't trust any PR's own claims: check everything yourself. Your output in the morning must let the owner simply release.
Every 20 minutes, for the whole run and until every T1–T6 PR is either merged or rejected:
1. List the open PRs titled "T1-…" to "T6-…" and #30 that are marked Ready.
2. Review each Ready PR against this checklist:
   - CI green (lint, tests, verify, Lighthouse where it runs).
   - It does what its package says, and nothing outside it. No workflow, secret, deploy or Odoo customisation changes. Migrations are inside its thread's number range.
   - Open the Figma frames it lists and compare them with its screenshots at 390 and 1440. Same sections, order, shapes and components; placeholders where content is missing; no invented copy.
   - Read the diff for: secrets in client code, auth checks on every new API route (owner-only routes really owner-only), SQL injection (bound parameters only), upload type and size limits, rate limits on public forms, and personal data in logs.
   - Tests exist for the package's listed tests, and they fail without the change (spot-check at least one by reverting it locally).
3. If the PR fails only on SMALL things (a typo, a missing test, a style token, a lint fix, a missing alt text, a broken link), fix it yourself with commits titled "review: …" on that PR branch.
   If it fails on anything bigger, comment "CHANGES:" plus an exact numbered list, and move on.
4. If it passes: squash-merge into the base branch. ONE merge at a time:
   - Wait for Verify AND "Deploy TNGO test" to go green on the merged commit before the next merge.
   - Never push while a run is in progress.
   - If a deploy fails with TEST_RECEIPT_INVALID, re-run it once. Any other failure: revert that merge and comment the reason on the PR.
5. After each successful merge, smoke-test the test site (https://tngo-tv-test.zenas-capetown.workers.dev or tngotv.com):
   - the pages that PR touched, at 390 and 1440
   - sign-in
   - one film play
   - Stripe test checkout, once Academy is merged
   If something broke, revert the merge and send it back with "CHANGES:".
Merge order preference, when several are Ready: T6 security / SEO → T1 gate → T3 Academy → T2 Studios → T5 Social / Search → T6 edit mode → T4 App (#30).
Before you finish (about 4.5 hours, or once everything is merged or rejected):
6. Run the full journeys from docs/RELEASE-RUNBOOK.md section 2 on the test site at 390 / 1440 / 1920, plus Lighthouse mobile on the 7 key pages. Record pass / fail.
7. Write docs/releases/beta-2026-10-27.md and commit it (docs only):
   - VERDICT: GO or NO-GO, in one line at the top
   - Release SHA (the current base-branch head, all green)
   - Merged: one line per PR, with what it does
   - Not merged: one line per PR, with the exact reason
   - Journey results table (page × width × pass/fail) and Lighthouse scores
   - Production settings Dot must set before release: BETA_GATE=on, ODOO_ENABLED=false, plus any new env vars the merged PRs need (names only, never values)
   - Migrations included (numbers and file names)
   - Known issues that don't block the beta
   - Owner to-do: OWNER TO CONFIRM wording list, Odoo clean-up per docs/odoo-removal.md, Feedback page location
8. Post the VERDICT line and the link to that file as your last message.
NEVER add [release-tngo]. Never touch production, Boston, secrets or workflows. Releasing is Dot's job, following the runbook.
```
