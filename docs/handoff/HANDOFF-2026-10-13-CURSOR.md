# TNGO handoff — 13 October 2026 (for Cursor)

Branch: `claude/integrate-lanes-20261009` (all work is committed and pushed here).
Read `AGENTS.md` first. Owner is new to coding: explain in plain steps, one step at a time,
never ask for private keys in chat. Stripe stays TEST ONLY. Google Drive is read-only.

## 1. URGENT — films on tngo.tv do not play in the site's own player

State now (live version `84868de0…`, commit `b542d82f`):
- 9 of the 10 approved founding-brand films were switched from Cloudflare Stream to **Mux**
  on 12 Oct (`scripts/acceptance/production-mux-switch.mjs`, CI tag `[mux-switch]`).
  The 10th (Hardy "Project X Carbon Hunter", `official_media_c5b23e171b1e035b473bf173`) was
  put back automatically — it has no `media_uploads` rights record, so the playback route 404s.
  Do not fabricate a rights record; it needs a real upload/rights confirmation.
- The playback API works: `/api/v1/official-channel-media/{id}/playback` → 200 with a signed
  `https://stream.mux.com/….m3u8?token=…`; the master and rendition manifests return 200, and
  hls.js 1.7.0 (same version the site bundles, `enableWorker: true`) plays 2+ seconds when run
  directly on the page (only a non-fatal `bufferAppendNoProgress`).
- BUT pressing **Play in the site player** (`app/manufacturers/official-media-library.tsx`)
  shows "THIS FILM COULD NOT BE LOADED". Mux chunk requests start and are then aborted
  (player teardown). A request for `/assets/short-form-DXEc-XZJ.js` returns 404 on the brand/
  watch pages (seen before and after a clean redeploy) — check whether that dynamic import is
  what calls `failPlayer()`.
- Diagnostics run in CI: tag `[players-check]` (job `mux-switch` in
  `.github/workflows/release-production.yml`, step "Press Play on every brand page"). It
  prints "Brand players on tngo.tv" and "Player diagnostics" annotations (console errors +
  failed requests) and pushes screenshots to branch `review-site`.
- Read annotations with `gh api repos/{owner}/{repo}/check-runs/<job id>/annotations`
  (log downloads are blocked in the Claude environment; may work for you).

Fix options (pick the first that works, then prove with `[players-check]`):
1. Find why the site player fails: log the hls.js `ERROR` event details and `video.error` in
   `official-media-library.tsx` (temporarily `console.warn`), reproduce on tngotv.com first.
   Look at the 404 `short-form-*.js` chunk import, `crossOrigin`, MSE/codec handling for the
   portrait (Hardy 1080×1920) film, and the `canPlayType` branch.
2. If it cannot be fixed quickly: switch the 9 films back to Stream. The old Stream UIDs were
   overwritten in `media_assets.provider_asset_id`. Recover them from Cloudflare Stream (list
   videos, match by duration/filename to `media_assets.filename`) or restore D1 Time Travel to
   bookmark `000005b3-00000006-00005102-cd9d7d29cfdf9624304ad6b75e0bd4a4` (taken just before the
   switch, 12 Oct ~15:30 UTC) — a full restore loses every D1 write since then, so prefer
   targeted UPDATEs. Mux rows in `media_asset_mux_playback` can stay.
Acceptance: `[players-check]` shows `sitePlayer.state: "playing"` and `playerFitsScreen: true`
for all four brands, on desktop; then check phone width.

## 2. What is live on tngo.tv (Cloudflare Worker `tngo-tv`, D1 `1a8c5a4d…`)
- Founding brands POF USA, Hardy, Archon, Grayboe: 3 featured films each; other films are
  private drafts (team practice).
- Partner demos `/demo/*` (brand, creator, instructor, advertiser).
- **TNGO News** `/news`, `/news/[slug]`, `/news/latest` (302), `/news/rss.xml`,
  `/api/v1/news`, `/api/v1/news/latest` (CORS: customnation.co.za, shotbonus.com,
  ammosync.com; GET only; cache 300 s). Only `/news*` on tngo.tv is indexable; rest of tngo.tv
  and all of tngotv.com stay noindex (`lib/domain/news.ts` `isIndexableNewsPath`).
  - Import from Notion data source `3f025575-9254-4084-ba96-81353f9b8b39` (Monday MUSE —
    Syndication). Only Status=Approved; on success sets Published + Live URL + Site notes; on
    failure sets Hold + reason in Site notes. Test site imports read-only.
  - Photo rule: one 16:9 headline photo (≥1600×900, JPG/PNG/WebP <8 MB) + alt text + credit,
    uploaded to the row's "Hero image" field; copied into R2 `news/hero/…` and served at
    `/news/images/…?w=640|1280|1920`. Same 16:9 frame everywhere; images only scale.
  - Cron: Mondays 04:00–10:00 UTC every 30 min; plus on-demand when /news is visited (15 min)
    and Studio → News → Import now. `NOTION_TOKEN` is set on the Worker.
  - Standard written in Notion: TNGO Newsroom → TNGO Internal Templates → "TNGO News — article
    standard"; template row "TEMPLATE — duplicate me" (Hold).
  - 12 Oct edition is still Draft and has no photo: owner must add photo, alt, credit, Approve.
- Mux signing key is on the production Worker (`MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY`).

## 3. Test site and Odoo
- Test site tngotv.com = Worker `tngo-tv-test`, D1 `a0993dfe…`. Deploys on every push.
- Odoo test copy: `tngo-tv-test-12102026.odoo.com`, UUID `6321c716-9d7d-4ff7-beaa-c5753b20bdae`,
  neutralised (mail disabled), expires **2026-10-28**. All test scripts are pinned to it.
  It has no saleable shop products (live Odoo has none), so shop tests have nothing to sell.

## 4. How releases and checks work (GitHub Actions; the commit message tag triggers the job)
- `[release-tngo]` → full production release: verify must pass for that commit, baseline check,
  security audit, D1 backup to Boston `/srv/tngo/backups/release-*` with restore proof, Time
  Travel bookmark, migrations, `wrangler versions upload/deploy`, after-checks, automatic
  rollback on regression, News settings (schedule + NOTION_TOKEN).
- `[news-check]` news pages/feeds/CORS/indexing on both sites (+ test-site layout sample).
- `[players-check]` brand players on tngo.tv. `[mux-switch]` the Mux switch (already done).
- `[odoo]` read-only Odoo test-copy probe. `[news-connect]` re-save NOTION_TOKEN + test import.
- Local: no `node_modules` here; tests run in CI (`node scripts/cloud-verify.mjs`).

## 5. Next work, in order (owner-approved direction)
1. Fix §1 (site player) — top priority.
2. Build the new **brand page** from Figma file `LrmLv0ZJTxj9ILILjCwULx` ("TNGO Page Designs",
   page "02 Brand page"; desktop frame 7:2, phone 23:2, TV 23:96, format board 9:162):
   rows in order Films (16:9) → Stories (9:16) → Flares (posts, 4:5 photos); empty rows hidden;
   icon-only player controls; "Up next" under the phone film player.
3. Upload standard in code: accept only 16:9 ≥1920×1080 films, 9:16 ≥1080×1920 Stories
   (≤3 min), 4:5 ≥1080×1350 Flare photos; refuse anything else with the exact export size.
   Vetted businesses publish instantly (replace the review queue; keep takedown + rights
   tick-box). **Academy course videos keep TNGO review.**
4. Flares (posts) feature: brand message board. Lingo: Posts=Flares, Share=Flip, Like=Hit,
   dislike=Miss, Save=Bunker (plain word shown under icon at launch).
5. Apply typeface **Plus Jakarta Sans** site-wide (colour tokens in `app/globals.css`).
6. Design (Figma) then build the **Creator page** and **Academy course page**, then check Odoo
   eLearning against the Academy design. Owner also mentioned "creator." and "academy."
   web addresses — confirm with the owner whether he wants creator.tngo.tv / academy.tngo.tv.
7. Security headers on tngo.tv (none today): CSP, HSTS, X-Content-Type-Options, Referrer-Policy,
   Permissions-Policy — must allow stream.mux.com / *.mux.com, Clerk, Stripe test, images.
8. Two more Grayboe originals from the owner: review (no Custom Nation/Tactical Nation content)
   with `[originals-review]`, add to `data/mux-approved-originals.json`, send to Mux.

## 0. TIMELINE (owner, 13 Oct) — follow this order
1. Finish §1 + §5 items 2–7 (the 7 website prompts), one at a time.
2. Then the App (§5b): catch it up to the website.
3. **Saturday 17 Oct: website + app ready for testing.**
4. Then full checks again + automated repeat testing (§5c).
5. Then invites to brands, creators, instructors, advertisers.

## 5b. THE APP — ESSENTIAL (owner, 13 Oct). Starts after the 7 website steps.
Current state: `mobile/` is an Expo / React Native **fixture preview** only (Catalogue, Watch,
Library, Lesson, Account on synthetic accounts and one bundled test video). No real sign-in,
API, films, payments; no store builds; no TV app. Read `mobile/README.md` and
`docs/app-readiness/CONTRACT.md`, `STORE-OPERATIONS.md`, `DEVICE-ACCEPTANCE.md`.
Work, in order:
1. Mobile API contract on the site: read-only catalogue/brand/film endpoints + signed playback
   (reuse `/api/v1/official-channel-media/{id}/playback`, Mux signed HLS via expo-video).
2. Real sign-in with Clerk in the app (`@clerk/expo`, tokens in expo-secure-store). Test site
   tngotv.com first; no production keys in the repo.
3. Restyle to the Figma design (phone frames on "02 Brand page"): Films → Stories → Flares,
   icon-only player controls, Up next, lingo (Flip/Hit/Miss/Bunker), Plus Jakarta Sans.
   App icon = **G mark only**.
4. Installable test builds for the owner's phone via EAS internal distribution (Android APK
   first; iOS needs the owner's Apple Developer account — ask him, never handle his password).
5. Payments stay Stripe TEST only; follow app-store rules for digital purchases (ask owner).
6. TV app (Android TV / Apple TV) after phone is accepted; full TNGO wordmark on TV.
Acceptance: owner installs on his own phone, signs in, plays a founding-brand film.

## 5d. PostHog (owner has credits) — set up alongside the App, ready for Saturday testing
- Website (posthog-js) and App (posthog-react-native), one PostHog project for TNGO; US cloud (`https://us.i.posthog.com`).
- Product analytics + funnels (brand page → Play → watched to end; sign-up; Flares), session
  replay with all inputs masked, error tracking (player failures), feature flags (roll out
  Flares etc. per brand), surveys for testers. Later: per-brand performance reports.
- Use anonymous IDs only; never send names, emails or other personal data. Key goes in
  hosted settings via CI, never in source. Test site and live site as separate environments.
- Owner action: create the PostHog project and add its project key as a GitHub secret.

## 5c. Repeat testing ("1000 test runs") — build after the App
- Customer journeys as Playwright tests (age gate, sign up/in, brand page, play a film on
  desktop + phone sizes, Flares, News, Academy course, Stripe TEST checkout, studio upload
  rules, sign out). Run each 1000 times with `--repeat-each` in a GitHub Actions job
  (`[soak-test]`), split across parallel workers; report pass rate, slowest steps, failures
  with screenshots. Target **tngotv.com only**, with test accounts.
- Load test with k6 (or Artillery): ramp to many simultaneous viewers on tngotv.com pages and
  the playback API. Never load-test tngo.tv without the owner's go-ahead.
- App: same journeys with Maestro on an Android emulator in CI, repeated.
- Gate before invites: ≥99.9% pass, no data leaks between accounts, no paid Stripe calls.

## 6. Waiting on the owner
- Apple Developer account (paid, his name) and Google Play Console account, for app builds.
- 12 Oct Monday MUSE: photo + alt + credit, then Approved.
- Brand kit choices on Figma page "05 TNGO brand kit": icon option A/B per signature icon;
  names for Stories and Follow; whether Miss = dislike.
- DECIDED 13 Oct: the app icon (phone home screen, app stores, browser tab) is the **G mark
  only**, not the full TNGO wordmark. Use the G for all app icons and favicons.
  Inside the site/app: small spaces (phone header, small tiles) use the G; where there is
  room (laptop/desktop header, TV app, splash screens) show the full TNGO wordmark.
- Grayboe originals.

## 7. Don'ts
- Never deploy placeholder bindings or copy production secrets to the test site.
- Never publish Draft/Hold news; integrations create Draft rows only.
- Never fabricate brand media, rights confirmations or labels.
- Never print secrets; secrets go GitHub secret → Worker hosted secret via CI.
- Nothing on Boston except via the release workflow; ask the owner before changing Boston.
