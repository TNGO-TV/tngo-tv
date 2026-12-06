> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

TNGO — BUILDER C: TNGO SOCIAL AND THE MOBILE APP. Owner, 8 Nov. This file is your complete instruction.
Branch: claude/run3-social. Migration numbers: 0164–0169.
Figma: TNGO SOCIAL file GmK6DCo7cOCda91drHKmGT (pages 01 Feed, 02 Flares, 03 Stories, 04 Profiles, 05 Follow & Discover, 06 Notifications, 07 Comments, 08 Bunker, 09 Settings, 10 Messages) and the App page "11 App" in TNGO TV OuJqkqHVlyF6IQvoGm5vuC.

Web (/social on tngo.tv):
1. Map every /social screen to its TNGO SOCIAL frame in docs/figma/page-map.json (one entry per screen: feed, discover, flare, story viewer, story composer, Flare composer, profile, followers, notifications, comments, Bunker, settings, onboarding, messages), at 390 / 1440 / 1920. Draw any missing size from 60:2 components in "FOR OWNER APPROVAL".
2. Build Messages to its frames: one-to-one conversations between accounts that follow each other, text and Flare shares, unread counts, block and report, stored in D1. Respect existing blocks. No messages to or from a blocked account.
3. Match every /social screen to its frames (checker 0 / 0).
4. Signed-in acceptance on tngo.tv with a real test account: post a Flare (4:5) and a Story (9:16, up to 60 s), Hit / Miss / Flip / Bunker, comment, follow, receive a notification, send a message.

Mobile app (mobile/ — Expo 56, React Native 0.85, phone only):
5. Fix the one failing mobile test (Academy clears old records on background).
6. Switch the Academy catalogue on against the live D1 Academy APIs.
7. Add Story creation (9:16, up to 60 s) and Messages to the app, matching the frames.
8. App screens match the "11 App" and TNGO SOCIAL phone frames.
9. Set the final bundle identifier to tv.tngo.app (iOS and Android) and the app scheme to tngo.
10. Prepare the Android preview build: everything in mobile/README.md "Android setup" that does not need an owner secret. List exactly what the owner must create (Expo project, EXPO_TOKEN, Clerk publishable key, keystore) in your report. Do not run EAS without those.
11. Mobile checks before every push: in mobile/, npm run typecheck, npm run lint, npm test, npm run export — all pass.

== MODE: BUILD AND SHIP (owner, 4 Nov) ==
- EVERYTHING IS APPROVED. Do not ask questions, ask for approval, or post plans and wait. When something is unclear, take the reading that fits the Figma files and this brief, note it in your report, and keep going.
- Repo TNGO-TV/tngo-tv. Base: claude/integrate-lanes-20261009 (live on tngo.tv at 3075a877). Push to YOUR branch only. Claude merges your branch into integration, and Cloudflare Workers Builds deploys tngo.tv.
- Before every push: node scripts/cloud-verify.mjs passes (type-check, lint, build, every test). Fix code, never tests. No skips, no todo.
- Push every checkpoint as soon as cloud-verify passes. Post one line per push: "PUSHED <branch> <sha> · <what>".
- Figma: components only from 00 Foundations 60:2, never scale an instance, Device variants, TNGO colour variables and text styles only. Placeholders show at their exact shape with their label (lib/domain/media-placeholders.ts) via Placecard / SlotMedia / TextPlaceholder. Nothing hidden when empty. No invented copy, people, prices or media.
- Checker rule (owner-approved): geometry rounds Figma values to Chromium's 1/64 px grid, then must match exactly; pixel threshold 0 with anti-aliasing-only differences excluded.
- Data: D1 migrations additive only, inside your number range; never edit an applied migration or drop a table. Stripe TEST mode only; prices set by the server; only a signed webhook marks anything paid.
- NEVER: secrets, Stripe live mode, Cloudflare settings, .github workflows, tngotv.com, the words demo / sample / "test mode" / "layout test" on any screen. On the Boston server, work only inside your own workspace folder.
- No "done" with an open item. Final message: one report — every item, its frame IDs, checker result and SHA.
