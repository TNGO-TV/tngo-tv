# TNGO build plan — owner instruction, 19 October 2026

Every agent (Grok, Cursor, Codex, Claude) reads this first, then **docs/OWNER-DEFAULTS.md** (decide from it; don't ask). It replaces earlier plans.

## Hard rules
1. **Only the owner or Dot (owner's release manager, 23 Oct; see docs/RELEASE-RUNBOOK.md) releases to tngo.tv.** The only release path is the "Release TNGO to tngo.tv" workflow
   (`[release-tngo]` on `claude/integrate-lanes-20261009`), and it waits for the owner's approval
   in GitHub. Never create, copy or run any other deploy, rollback, cleanup or version-switch workflow.
   Never delete Worker versions or deployments.
2. **Work on your own branch** `grok/<thread>` from `claude/integrate-lanes-20261009`. Open a pull
   request. Command merges only owner-approved work.
3. **No Figma (owner, 6 Dec 2026).** Figma is retired. Pages are designed and built in code, one
   page at a time, then released to tngo.tv.
5. **No AI-written copy.** No design notes, placeholders, rules, disclaimers, "this page…"
   explanations, "no commerce" messages, floating widgets or labels like "View full photograph".
   Real content only: brand names, film titles, buttons. Few words.
6. **Media standard everywhere**: films 16:9, Stories 9:16, Flares 4:5. The image fills its tile
   (no dark boxes, no letterbox). Titles wrap to two lines, never cut off.
7. Stripe test only. Never print secrets. Never invent brand media or rights records.
8. **Node.js 22.23.4 or newer** (21 Oct 2026 security release). Use it for every build and test; rebuild, don't just upgrade.

## Decisions already made
- Typeface Plus Jakarta Sans; existing colour tokens in `app/globals.css`.
- App icon = G mark only; full TNGO wordmark on laptop/TV.
- Lingo: Flares (posts), Flip (share), Hit (like), Miss (dislike), Bunker (save).
- PostHog on the US cloud, anonymous only.
- News: Monday MUSE from Notion (Approved rows only); homepage shows a News row.

## Build order
1. **Homepage + basic intro** — section structure: Hero → Who TNGO is → Channels (Brands, Creators, Academy, News) → How it works (Films, Stories, Flares) → Flares + app → News block → Opportunities (Brands, Instructors, Creators) → Academy → Join → Footer. Do not drop sections. — what first-time users see; where members come for daily updates.
   Explains TNGO and its features in pictures. News block (owner, 19 Oct), in order:
   **News** (large Feature left, 3–4 sub-category stories right) → **Sport** "Sponsored by ShotBonus"
   (3 in a row) → **Brand Spotlight** (3 in a row; TNGO's team picks a product from a newly signed brand,
   runs a live review and shooting day, then publishes the article plus film, Stories and Flares,
   all linked to the brand's channel) → **Industry Watch** (3 in a row). Each has "More" to its News section. Never hidden: empty slots show placeholder boxes (owner, 27 Oct).
   Homepage and Academy use a **light theme** (lime as fill/button with dark text); Watch, player,
   brand and creator channel pages stay dark.
2. **Brands space opening window** (/brands, owner 20 Oct; reference `docs/design-refs/brands-opening-carousel.png`):
   dark; short big headline; a **curved 3D carousel** of brand tiles (each = the brand's own 16:9 hero
   photo with its white logo centred), arrows + thin progress line below; tap a tile → that brand's
   channel. Only signed brands appear; new brands slot in automatically.
   **Brand pages** — one standard: Films → Stories → Flares rows (Netflix-style), template frames
   (old file `7:2` desktop, `23:2` phone, `23:96` TV — copy into "02 Brand pages").
3. **Academy** = the entire TNGO eLearning platform, on TNGO D1 with H5P (owner, 27 Oct); never a channel.
   Channels inside it (owner, 19 Oct): **Firearms 101, Skills and Training, Gunsmith, Sport Shooting,
   Advanced Skills** (five channels, each with its courses). Courses sit in their channel; lessons inside courses. My learning,
   checkout and "Teach on TNGO" (instructor sign-up + onboarding → TNGO lead) are part of Academy.
4. **Creator** — creator home, creator channel page, creator sign-up and onboarding.
5. **News** — section menu; Feature, Sport (ShotBonus), Brand Spotlight, Industry Watch lists;
   article page. Stories from Notion with a Section field.
6. **Watch + film player** — plays Mux films on phone, desktop, TV.
7. **Social** (TNGO SOCIAL): feed, Flare view/create, Stories, profiles, follow, search,
   notifications, comments, Bunker, settings; messages design only.
8. **App** (`mobile/`) catches up to 1–7; Android test build.
9. **Live check** on tngo.tv after every release (docs/RELEASE-RUNBOOK.md).

## After launch: TNGO Studio Cut (owner, 19 Oct)
TNGO's own AI editing service for the firearms industry, self-hosted so no outside tool's content
rules apply (Whisper, auto-editor, ffmpeg, PySceneDetect, YOLO reframing). Raw footage in → review
film 16:9, Stories 9:16, Flares stills 4:5, captions and an article draft out; a human editor finishes.
Used first for Brand Spotlight shooting days, then offered to brands and creators from their studio.
