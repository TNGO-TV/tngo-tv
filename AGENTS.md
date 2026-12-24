# TNGO development

Follow the current owner order and your thread's slice queue. Read `docs/handoff/HANDOVER.md` and `docs/handoff/decisions.md` for project context.

## Changes and releases

- Work only in your assigned lane and files explicitly lent to your slice.
- Start from `main`. Use one clean `<area>/<short-name>` branch (no AI prefixes) and one PR per slice. Prefix its title with the slice ID or area.
- Check existing open and merged PRs first. Address Claude's review comments before starting another slice.
- Use Node.js 22.23.4 or later. Install with `npm run install:ci`. Format changed files with `npm run format -- <files>`.
- Run `node scripts/cloud-verify.mjs` before each push. Keep every check, test and threshold. Cover new behavior under `tests/*.test.mjs` and use actual migrations for D1 tests.
- The PR body includes the slice summary, the last 15 verification lines, affected routes, findings, other-lane work and owner actions.
- Push only your feature branch. Claude reviews and merges. Leave Cloudflare configuration, secrets, workflows and deployment to the release owner.

## What keeps tngo.tv from breaking (8 Dec 2026)

- **Release gate.** Cloudflare deploys only `release/tngo-tv`. The Verify workflow moves it, and only to a live-branch commit whose checks, all test shards and the browser check passed. Never push to `release/tngo-tv` yourself.
- **Merge only on a green Verify run for the PR's head commit.** If GitHub Actions cannot run (startup_failure, billing), do not merge: no CI means no merge.
- **Browser check.** `node scripts/acceptance/rendered-pages-check.mjs` (after `npm run build`) opens every page in `tests/fixtures/pages/routes.json` at 390 and 1440, signed in where needed. It fails on a collapsed column, a second side menu or header, sideways scroll, unstyled pages, wireframe words, console errors and crashed requests. Every new page goes in `routes.json` with the `checkPath`, `identity` and `fixture` it needs; a test enforces this.
- **Stylesheets are global.** A class name may be styled in one stylesheet only (`tests/css-ownership.test.mjs`). Prefix new classes with the component's own name. Never delete CSS by static analysis alone: run the browser check.
- **Database tests count like D1.** Production D1 counts trigger writes in `meta.changes`. Never compare `meta.changes` to an exact number; use `wroteRow`/`wroteRows` from `lib/server/d1-changes.ts`. Only `0` may be compared exactly; `tests/d1-changes-guard.test.mjs` fails on any other exact comparison in `app/`, `lib/` or `worker/`, and `tests/support/d1-changes.mjs` (preloaded for every test) makes node:sqlite adapters count trigger writes like D1.
- **Return await inside try/catch** in server code (lint enforced), or the error skips the catch and becomes a bare 500.
- After merge, check affected pages at 390, 1440 and 1920 pixels for HTTP 200, asset failures, console errors and horizontal overflow.

## Data and access

- Authenticate through the server sign-in context. Authorize each route server-side and check the request origin for writes.
- Use bound D1 parameters and validate uploads by content. Migrations are additive and journaled. Leave applied SQL intact and keep triggers within D1's expression depth limit.
- Reserved migration ranges are A 0170–0179, B 0180–0189, C 0190–0199, D 0200–0209 and E 0210–0229.
- Keep credentials, tokens, cookies, message bodies and personal details out of responses and logs. Handle errors explicitly with safe responses.
- Keep Stripe in its sandbox. Imported media stays private until approved. Respect publication, licensing and editorial review.

## Presentation

1. **Approved Palette ONLY:**
   - Pure Crisp White: `#FFFFFF`, exactly, for every light background on the public site. No off-white tint: `#F6F7F8` is retired there (Jonathan, 24 Dec 2026) and stays only in Studio tools. NO beige/cream (`#f8f7f3`, `#f1efe9`, `#f4f3ee`).
   - Charcoal / Obsidian: `#333333` (logo charcoal), `#111315` (primary ink / dark bands), `#0E1012` (deep broadcast black), neutral muted ink `#4A4F55` / `#626870`.
   - Exact TNGO Logo Lime: `#C6D92C` ONLY.
2. **ZERO Olive / Baby-Puke Green — BANNED FOREVER:**
   - NEVER darken `#C6D92C` into olive/muddy green (`#4b5700`, `#4e6100`, `#3b4600`, `#4a5b0c`, `#556b00`, `#5c6810`, `#607200`, etc.) to pass contrast on white.
   - On white (`#FFFFFF`), ALL text, kickers, badges, borders, and links use **crisp charcoal `#111315` / `#333333`**.
   - `#C6D92C` appears on light pages ONLY as: (a) a solid `#C6D92C` button/pill with `#111315` dark text on top, (b) a crisp solid `#C6D92C` accent bar/rule, or (c) `#C6D92C` text inside a solid `#111315` dark badge. Never `#C6D92C` or darkened olive text directly on white.
3. **ZERO Off-Brand Lime & ZERO Glowing AI Slop:**
   - Ban `#c8e600` and `rgba(200, 230, 0, ...)`.
   - Ban neon lime `radial-gradient` glows, colored `box-shadow: 0 0 ...` halos, and gratuitous floating card drop-shadows.
4. **ONE Font Family Site-Wide (`Barlow`):**
   - No `ui-monospace`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, `Segoe UI`, or `Roboto` font-family declarations in UI components (only `code, pre` may use monospace).
   - Remove the `!important` font override hack in `app/globals.css` (lines 1122–1128) cleanly and set clean `Barlow` hierarchy via `--body` / `--display` tokens.
5. **No Boxed-Up Wireframe Lines & Grey Tile Clutter:**
   - Strip unnecessary 1px decorative divider boxes, nested card-inside-card borders, and muddy grey filler tiles across the pages in scope. Use clean whitespace, flat crisp surfaces, and strong typographic hierarchy instead.

**Figma is retired (owner, 6 Dec 2026).** TNGO no longer uses Figma. Do not match, compare against, export from or check pages with Figma, and do not add Figma tooling. Any older note, prompt, evidence file or runbook that says otherwise is void. Pages are being redesigned in code, page by page.

An empty media slot shows a neat neutral placeholder box with no size or format text. Never show wireframe words such as "Label", "Title" or "DD MON" on a page: use the real label, or a proper empty state. Use real approved material for brand slots. Preserve the product terms Flares, Flip, Hit, Miss and Bunker. Follow the owner's copy restrictions for every screen, template and email.

## Server logging

Use `logError(scope, error, context)` when an operation fails.
Pass the caught exception to record its redacted message, stack and up to two causes.
Use `logEvent(scope, context)` for normal operational events.
Choose a fixed scope such as `page.render` at the call site.
Pass the current Request as `context.request` for correlation, method and pathname.
Supply an HTTP status as `context.status` when available.
Keep credentials, message bodies, personal data and raw error text out of logs.
