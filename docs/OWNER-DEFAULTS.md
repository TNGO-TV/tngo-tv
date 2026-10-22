# Owner defaults — decide with these, do not ask (owner, 22 Oct 2026)

Every agent reads this with docs/BUILD-PLAN.md. If a situation is covered here, apply it and
note it in the PR description. Do not stop to ask.

## Only stop for
1. A finished Figma design needing the owner's OK before code.
2. A finished PR needing the owner's OK.
3. A change to live data: the Notion database, live Odoo, or tngo.tv.
4. Something impossible (no Figma access, a missing secret) — one line saying exactly what's missing.

## Media gaps
- **Wrong shape or missing image:** never crop, never letterbox, never stock/AI/made-up art.
- **Brand tiles and banners:** use a still from the brand's own 16:9 film via Mux thumbnails
  (`https://image.mux.com/{PLAYBACK_ID}/thumbnail.jpg?time=…&width=2560`, signed for signed IDs).
  Record the chosen time per brand.
- **Phone 9:16 banner:** the brand's own 9:16 Story still; otherwise show the 16:9 still full width.
- **Academy (no media yet):** typographic tiles — the channel or course name large in Plus Jakarta
  Sans on a solid TNGO palette colour, 16:9. Odoo course covers replace them when they exist.
- **Figma:** frames are templates at exact spec sizes; use real stills or the typographic tiles.
- List any missing asset in the PR so the owner can request it. Keep building.

## Copy
- Need a short line and none is given? Write one of under 8 words, plain, no claims; mark it in the
  PR as "owner to confirm". Academy intro: "Learn from the people who do it."

## Data and access
- Old Academy test courses: Range Day → Skills and Training; Competition Shooting → Sport Shooting;
  Skills → Skills and Training.
- Can't reach tngotv.com, tngo.tv or Odoo from your environment (403 etc.)? Work from the repo code,
  its tests and fixtures. Do not try other routes.

## Tooling
- Node.js 22.23.4 (see .nvmrc). Check `node -v`; if different, switch, reinstall, rebuild. Node 24.19
  and other older versions are unpatched — do not use them.
- Work on your own branch; PR into claude/integrate-lanes-20261009. Never deploy, never touch
  workflows or main.
