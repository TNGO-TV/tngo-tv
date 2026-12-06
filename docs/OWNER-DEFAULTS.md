# Owner defaults — decide with these, do not ask (owner, 22 Oct 2026)

Every agent reads this with docs/BUILD-PLAN.md. If a situation is covered here, apply it and
note it in the PR description. Do not stop to ask.

## Only stop for
1. A finished PR needing the owner's OK.
2. A change to live data: the Notion database or tngo.tv.
3. Something impossible (a missing secret) — one line saying exactly what's missing.

## No made-up content — anywhere (owner, 22 Oct)
- Remove every fixture or made-up title, name,
  course, story or brand from designs, pages and seed data shown to people.
- Never show a poster or other image cropped to fit a tile.

## Placeholders (owner, 22 Oct)
- **Figma is retired (owner, 6 Dec 2026).** TNGO no longer uses Figma. Nothing is matched or
  checked against it.
- **Site:** any media slot without real content shows a neat neutral placeholder box at the slot's
  shape (16:9, 9:16, 4:5), with no size, format or wireframe text. Text slots never show wireframe
  words ("Label", "Title", "Price", "DD MON"): use the real label or a proper empty state. Never
  hide an empty section; never fill it with fake content.
- Brand tiles/banners: a still from the brand's own film only when the film is that shape;
  otherwise the brand's logo on a dark tile,
  until the brand supplies a 2560×1440 banner.
- List missing assets in the PR so the owner can request them. Keep building.

## Copy
- Need a short line and none is given? Write one of under 8 words, plain, no claims; mark it in the
  PR as "owner to confirm". Academy intro: "Learn from the people who do it."

## Data and access
- Old "TNGO Test" Academy courses are test data: never show them in designs or on the site.
- Can't reach tngo.tv from your environment (403 etc.)? Work from the repo code,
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
- No written copy, no made-up names, no invented paragraphs.
- Matches the layout the owner described in BUILD-PLAN.md section by section.
Your report is one line per frame: link + "checked". Nothing else.

## Do exactly what you are told (owner, 23 Oct)
- Do only the work in your prompt. Do not invent tasks, pages, variants or "improvements" nobody asked for.
- Never rebuild, replace or "redo" a master frame Command or the owner set. Build on it.
- "Stop work on X" means stop. Don't add more versions of X.
- Stay on your own page(s). Don't build other threads' pages anywhere.
- If an instruction seems to conflict, follow the newest prompt from Command. Don't make up your own rule.
- Anything outside your prompt gets moved to Archive and redone at your cost in time.
