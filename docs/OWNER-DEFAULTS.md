# Owner defaults — decide with these, do not ask (owner, 22 Oct 2026)

Every agent reads this with docs/BUILD-PLAN.md. If a situation is covered here, apply it and
note it in the PR description. Do not stop to ask.

## Only stop for
1. A finished Figma design needing the owner's OK before code.
2. A finished PR needing the owner's OK.
3. A change to live data: the Notion database, live Odoo, or tngo.tv.
4. Something impossible (no Figma access, a missing secret) — one line saying exactly what's missing.

## No test, demo or fake content — anywhere (owner, 22 Oct)
- Remove every "TNGO Test", "Test", "Demo", "Example", "Sample", fixture or made-up title, name,
  course, story or brand from designs, pages and seed data shown to people.
- Never show a poster or other image cropped to fit a tile.

## Placeholders (owner, 22 Oct)
- **Figma designs:** every image or item slot is a clean placeholder container: a plain neutral
  frame at the exact shape (16:9, 9:16, 4:5, banner 2560×1440, phone banner 1080×1920) with only its
  size in small type, e.g. "16:9 · 1920×1080". No fake titles, no test names, no stock or brand art
  forced into the wrong shape. Real brand media only where it is already the right shape.
- **Beta (owner, 26 Oct):** 1000 real invitees, so there must be no hint of a demo. Invitees see a clean branded empty tile (dark panel + small TNGO mark, exact shape, no size label) where content is missing. Figma size labels and upload controls appear only to the owner/staff in edit mode. No demo pages, no test/sample content, no "test mode" text.
- **Site (owner, 25 Oct):** the site matches Figma, placeholders included. Any slot without real content
  shows the same Figma placeholder (exact shape + size label). That lets the owner walk the site and
  create the copy, images and design ideas in place. Never hide an empty section; never fill it with
  fake content.
- Brand tiles/banners: a still from the brand's own film only when the film is that shape;
  otherwise a placeholder container in Figma and the brand's logo on a dark tile on the site,
  until the brand supplies a 2560×1440 banner.
- List missing assets in the PR so the owner can request them. Keep building.

## Copy
- Need a short line and none is given? Write one of under 8 words, plain, no claims; mark it in the
  PR as "owner to confirm". Academy intro: "Learn from the people who do it."

## Data and access
- Old "TNGO Test" Academy courses are test data: never show them in designs or on the site.
- Can't reach tngotv.com, tngo.tv or Odoo from your environment (403 etc.)? Work from the repo code,
  its tests and fixtures. Do not try other routes.

## Tooling
- Node.js 22.23.4 (see .nvmrc). Check `node -v`; if different, switch, reinstall, rebuild. Node 24.19
  and other older versions are unpatched — do not use them.
- Work on your own branch; PR into claude/integrate-lanes-20261009. Never deploy, never touch
  workflows or main.

## "Done" means done (owner, 22 Oct)
Do not report "finished" until every item below is true. Check it yourself with a screenshot of each
frame before you post. If any item fails, fix it and keep going; don't stop to report it.
- Every page in your brief has Desktop 1440, Phone 390 and TV 1920 frames. No page left empty.
- Built only from 00 Foundations (60:2) components, colour variables and TNGO/ text styles. Zero
  unstyled text layers, zero scaled instances.
- Tile Title slot says "Title", Meta says "Label". The size label appears only inside the media box.
- Rows fill the full content width (no gap on the right). Phone: one full-width tile, swipe sideways.
- Phone has 20px side gutters; nothing touches the screen edge.
- No written copy, no test/demo names, no invented paragraphs.
- Matches the layout the owner described in BUILD-PLAN.md section by section.
Your report is one line per frame: link + "checked". Nothing else.

## Do exactly what you are told (owner, 23 Oct)
- Do only the work in your prompt. Do not invent tasks, pages, variants or "improvements" nobody asked for.
- Never rebuild, replace or "redo" a master frame Command or the owner set. Build on it.
- "Stop work on X" means stop. Don't add more versions of X.
- Stay on your own Figma page(s). Don't build other threads' pages anywhere.
- If an instruction seems to conflict, follow the newest prompt from Command. Don't make up your own rule.
- Anything outside your prompt gets moved to Archive and redone at your cost in time.
