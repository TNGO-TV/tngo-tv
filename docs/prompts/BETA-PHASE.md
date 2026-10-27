# TNGO beta phase: 6 thread prompts (26 Oct 2026)

Goal: invite-only **beta on tngo.tv**, with invitations going out on 27 Oct.

Paste **HEADER** at the top of every thread, then that thread's own prompt under it.
Thread 6 (Command) merges the PRs. Dot releases to tngo.tv using docs/RELEASE-RUNBOOK.md.

---
## HEADER (every thread)
```
TNGO, BETA phase. Invitations go out tomorrow, so everything below is about a working beta, not extras.
- Repo zenascapetown-code/tngo-tv. Base branch: claude/integrate-lanes-20261009. Pull it first.
- Read docs/BUILD-PLAN.md, docs/OWNER-DEFAULTS.md (including "Done means done" and "Do exactly what you are told"), docs/specs/*.md and docs/prompts/BETA-PHASE.md.
- Node 22.23.4 only. Figma TNGO TV: OuJqkqHVlyF6IQvoGm5vuC. Figma TNGO SOCIAL: GmK6DCo7cOCda91drHKmGT. Build exactly what the frames show, using the 00 Foundations components (60:2) and the app/globals.css tokens.
- The site matches Figma, placeholders included: an empty slot shows its Figma placeholder (shape + size label). Never hide an empty section. No test or demo content, no invented copy.
- Media shapes: Films 16:9, Stories 9:16, Flares 4:5. The picture fills its box: no cropping, no letterboxing.
- Stripe TEST mode only, including on tngo.tv during the beta. Never print secrets. Never invent brand media or rights records.
- Do NOT add custom fields, models, automations or modules to Odoo. The owner is being billed per line of custom Odoo code.
- Own branch, ONE pull request into claude/integrate-lanes-20261009. Never edit, add or run deploy, release or cleanup workflows. Never delete Worker versions. Releases are done only by the owner or Dot.
- The PR must pass lint, tests and verify. The PR description must include phone (390) and desktop (1440) screenshots beside the Figma frame links.
- Don't ask questions, don't post check-ins. Put anything truly impossible under "Blocked" in the PR description and keep going.
- Report: PR link + one line per screen: "screen · Figma link · checked".
```

---
## 1. Beta access and invitations (branch codex/beta-access)
```
Make TNGO invite-only for the beta, using the existing Clerk sign-in and the existing SES email sender (lib/server). Reuse the patterns in app/studio/brand-access and app/api/brand-studio/invitations. Don't build a second invitation system.
1. Studio page "Beta invites" (/studio/beta), owner only:
   - Add one email, or paste many.
   - Pick a role for each: Viewer, Brand, Creator or Instructor. For a Brand invite, also pick which brand (existing brand records).
   - Send. Show the list with status: invited, accepted, expired. Resend and revoke buttons.
   - Store invites in D1 (new table beta_invites: email, role, brand_slug, token hash, status, invited_at, accepted_at). Invite links expire after 14 days.
2. Invitation email via SES:
   - Plain, TNGO logo, one button "Join the TNGO beta", sent from the existing TNGO sender.
   - The owner writes the wording: put the text in one editable template file, starting from a 2-line draft marked OWNER TO CONFIRM.
3. Invite link → sign up (Figma 08 Sign in & Onboarding: Sign up + Email verification) → role onboarding:
   - Brand → Brand Studio
   - Creator → Creator onboarding (Figma 04 Creator)
   - Instructor → Teach on TNGO onboarding
   - Viewer → Homepage, then social onboarding (pick interests)
   The role is set server-side from the invite, never from the URL.
4. Gate the site:
   - Signed-out visitors without a valid invite see a "Request access" page: email + role + submit, stored in D1 (beta_waitlist) and emailed to the owner. Plus Sign in.
   - Keep /legal/* and the age gate public.
   - Owner and staff are always allowed in.
   - Gate switch: env var BETA_GATE=on|off, default on.
5. A "Feedback" button on every page, for signed-in users:
   - A small pop-up: message, plus an optional screenshot upload to R2.
   - Saved to D1 (beta_feedback: user, role, page URL, device width, message, screenshot key).
   - The owner reads it at /studio/beta/feedback.
6. PostHog (anonymous, US), events: invite_sent, invite_accepted, signup_completed, onboarding_completed, feedback_sent.
7. Tests: invite token is single-use and expires; a role can't be changed via the URL; the gate blocks pages when on; revoked invites fail.
```

---
## 2. Brand Studio and Creator Studio uploads (branch codex/studios-upload)
```
Invited brands and creators must be able to fill their own pages tomorrow.
Figma:
- 09 Studios (Brand Studio, Creator Studio, upload states)
- 04 Creator (Creator home, sign-up, onboarding Profile → Channel → Payouts → Review)
- Supply map 02 Brand pages 81:2287
Extend the existing app/brand-studio code. Don't replace it.
1. Brand Studio: upload exactly the supply-map items:
   - banner: 2560×1440 for desktop, 1080×1920 for phone
   - mark: 1200×1200
   - white logo: 1800×600 PNG
   - Films: 16:9
   - Stories: 9:16, max 3 min
   - Flares: 4:5
   - About: max 600 characters
   - Links: website, contact email, shop link, social handles
   - Rights confirmation checkbox, required before publishing
2. Shape check on upload: wrong shape or too small → the "Wrong shape rejected" state with the required size. Never crop automatically.
3. Video goes to Mux (signed playback, existing secrets): processing state, then published. Images go to R2.
4. Publish:
   - The brand page (/brands/[slug]) and the Brands carousel update straight away (purge the edge cache, already built in #35).
   - Each slot's placeholder is replaced by the real media.
5. Creator Studio: the same upload flow for creators, onto their creator channel (shared channel template 55:160).
6. Creator home, sign-up and onboarding from Figma 04 Creator. Payouts is a form that saves details only: no live payouts, no Odoo.
7. Owner review: new uploads go to the existing /studio/media-review queue before going public, unless the owner has marked the brand "trusted". Add that switch on the brand record.
8. Tests: wrong shape rejected; rights box required; unpublished media never public; one brand can't edit another brand.
```

---
## 3. Academy off Odoo: native courses (branch codex/academy-native)
```
The owner is stopping Odoo, which charges for API use and per line of custom code. Move Academy data into TNGO's own D1 database. Every Academy screen and Figma frame stays exactly as it is; only the data source changes. Update docs/specs/academy.md in the same PR: "TNGO D1 is the system of record; Odoo removed".
1. New D1 tables: courses, course_channels (the 5 channels), course_sections, lessons (video / slides / document / quiz / download, is_free, sequence, duration), lesson_resources, quizzes, quiz_questions, quiz_answers, enrolments, lesson_progress, quiz_attempts, certificates, course_reviews, course_leads. Keep the existing TNGO tables (notes, resume, annotations, interactions), re-keyed to the new lesson ids.
2. Write an adapter with the SAME interface as lib/server/odoo-academy-adapter so the screens don't change. Switch every Academy read and write to it. Remove the Odoo calls from the Academy paths.
3. Course Studio writes to D1:
   - outline, sections, lessons, upload (Mux for video, R2 for files)
   - Free access box (intro max 2:00, first lesson free, mark any free, sign-in for free)
   - quiz builder, pricing (price in USD), publish
4. Buying a course:
   - Stripe Checkout Session, ui_mode=elements, TEST mode, using the existing stripe-academy webhook path.
   - On payment, create the enrolment in D1. Free courses enrol on click.
   - Remove the Odoo sale.order step.
5. Leads (free-lesson sign-ins, Teach on TNGO applications, enquiries) go to D1 and are emailed to the owner via SES, instead of Odoo CRM.
6. Shop, instructor bookings and creator settlements still call Odoo. Put those behind ODOO_ENABLED=false (the default) and hide their buttons when it's off. Don't delete that code yet.
7. Produce docs/odoo-removal.md for the owner:
   - every x_tngo_* / x_mux_* field, model and automation the code ever created in Odoo
   - the exact steps to delete them in Odoo (Settings → Technical)
   - how to downgrade the Odoo plan once they're gone
8. Tests: enrol, progress, quiz pass/fail, certificate issue, free-lesson rules, Stripe test webhook → enrolment, and no Odoo network calls when ODOO_ENABLED=false.
```

---
## 4. App beta build (branch codex/app; continue PR #30)
```
Beta testers need the Android app tomorrow.
1. Finish PR #30 against the current base branch. Resolve conflicts with everything merged since.
2. Match the approved phone frames: 11 App, the new Academy phone masters (03 Academy), Homepage 78:560, Brands 54:53, Brand page 55:306, Watch / Player, Sign in / Sign up, and Social phone frames for Feed, Flares and Profile.
3. The app uses the same beta gate and invitations as the website (thread 1): invite link opens in the app, otherwise sign up in the browser and then sign in on the app.
4. EAS build, preview profile, internal distribution:
   - Attach the install link (APK) to the PR.
   - Add docs/beta-app-install.md: 4 plain steps for a tester to install the APK on Android.
   - iOS TestFlight only if Apple credentials already exist in EAS; otherwise put it under "Blocked".
5. Run Maestro flows on the Android emulator, with the results in the PR: open → brand page → play film; sign in → My learning → play lesson; create a Flare.
6. Mark PR #30 ready for review when done. The owner has approved the beta build.
```

---
## 5. Beta QA and fixes (branch codex/beta-qa)
```
Make the beta not embarrassing. Test tngotv.com (test site) end to end. Fix what's broken, and only what's broken. No redesigns.
1. Playwright at 390, 1440 and 1920 for every route in docs/RELEASE-RUNBOOK.md section 2:
   - Every page loads with no console errors and no 404s on assets.
   - Every button and link goes somewhere real.
   - Media plays.
   - Stripe test checkout completes.
   - Sign-up, sign-in, sign-out and delete account work.
   Save the suite as tests/e2e/beta-journeys.spec.ts so it can run again.
2. Compare each page with its Figma frame. File differences as a checklist in the PR, and fix spacing, broken layouts and overflow at each width.
3. Fix every failure you find in small, separate commits. If a fix belongs to another thread's open PR (threads 1–4), list it under "For thread N" instead of touching their files.
4. Error tracking:
   - Server errors log to the existing analytics with route + status and no personal data.
   - Add a /studio/beta/health page: last 24 h error count by route, and the last deploy SHA.
5. Lighthouse mobile at 90 or higher on Homepage, /brands, a brand page, /academy, a course page and /watch. Fix any that fail.
6. When threads 1–4 are merged (check the base branch), rerun the whole suite and post the final pass/fail table on the PR.
Do NOT run the soak test. Dot does that, per the runbook.
```

---
## 6. Command: merge and release prep (no branch)
```
You are Command. You review and merge. You do not build features, and you never release.
1. Merge order, as each PR is ready: 3 Academy native → 1 Beta access → 2 Studios → 5 QA fixes → 4 App (#30).
2. For each PR:
   - Checks green?
   - Screenshots match Figma?
   - Nothing outside that thread's prompt?
   - No new Odoo customisation?
   - No workflow or secret changes?
   If it passes, squash-merge it. If not, comment the exact failing items and don't merge.
3. One merge at a time. Wait for verify AND the test deploy to go green before the next one. Never push while a run is in progress. If a deploy fails, read its "Test deployment stopped" annotation; for TEST_RECEIPT_INVALID, re-run once.
4. Resolve conflicts by keeping both sides' intent, and update the tests they touch.
5. When all five are merged and green, write docs/releases/beta-2026-10-27.md:
   - what's in it
   - the release SHA
   - known issues
   - env vars to set on production: BETA_GATE=on, ODOO_ENABLED=false
   - the migrations in this release
   Then tell the owner and Dot it's ready for the runbook.
6. NEVER add [release-tngo]. Never touch Boston, secrets, or production settings.
```
