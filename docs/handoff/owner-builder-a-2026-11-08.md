> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

TNGO — BUILDER A: MATCH EVERY PAGE TO FIGMA. Owner, 8 Nov. This file is your complete instruction.
Branch: claude/run3-figma. Migration numbers (if any): 0146–0149.

Frames now exist for all 99 routes at 390 / 1440 / 1920 (docs/figma/page-map.json). Make every page match its frames.
1. Run npm run figma:check -- --page <route> at all three widths. If FIGMA_TOKEN is missing where you run, export the frames with your Figma tools and run the same comparison on those exports.
2. Fix every geometry and pixel difference until the checker reports 0 / 0. Build from the frame's exact positions, sizes and text styles; rebuild a section rather than nudge it.
3. Order: Homepage (77:457, 78:560, 75:4246) → Academy pages (except H5P screens, which Builder B owns) → Brands and brand page → Watch and player → News → Calendar → Creators → Search → Shop → Account → Sign in and onboarding → Legal → every Studio page.
4. Push each page (or small group) as soon as it reaches 0 / 0 and cloud-verify passes.
5. Report: every route with its frame IDs, its 0 / 0 checker result at each width, and the SHA.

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
