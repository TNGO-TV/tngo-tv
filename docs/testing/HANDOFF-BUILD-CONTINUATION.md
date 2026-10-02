# TNGO build continuation — 2 October 2026

## Owner instruction and scope

Continue the existing TNGO application directly toward launch. This is a build-only continuation: exclude logo development and retain the current branding. Do not scaffold a replacement or restart completed work. The owner wants real customer-facing behaviour, not demo content, filler, invented claims or repeated requests to inspect unfinished pages.

## Checked baseline

- Working tree clean at `af99618` before this handover; branch `codex/tngo-integrated-recovery` in `tngo-tv-current`.
- Latest recorded successful publication: v106, source `5b9a5a862707f555974c3c2ffebcd9af293de7fc`. Later commits are handover documentation, not new application releases.
- Receipt: `docs/testing/evidence/BRAND-MINI-SITES/publication.json`. This task has not independently rechecked the live deployment.
- Existing Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`. Preserve `.openai/hosting.json`, D1 `DB`, R2 `BUCKET` and package-lock.
- Customer URL used in this work: https://tngo.tv; native URL: https://tngo-tv.zenas-capetown.chatgpt.site. Repository instructions also name tngotv.com; inspect actual hosting before any domain work, do not alter domains as a side effect.
- This conversation was explicitly authorised as Central Command. Read repository instructions and the ownership assignment before implementation; preserve owner workspace boundaries and existing histories.

## Preserve the completed brand build

Read `docs/testing/HANDOFF-BRAND-MINI-SITES.md`. All four originals — Grayboe, Hardy, POF USA and Archon — share one standard mini-site template. Identity, website and social icons precede useful Watch Videos, About, Contact and Shop Now buttons. Shop Now uses each brand's own website for now. Real company About text, consistent banner treatment, uncropped photography and compact navigation replace generic explainers and duplicate actions.

Up to three Feature Videos and three Instructional Videos. Empty optional sections disappear entirely; older public videos remain in the library. Up to three reviewed User Experiences and three news/launch/special tiles are supported through the existing profile publication flow. Do not seed fake stories or announcements. User Experiences currently presents selected public films, not an implemented social-upload system. Managed video selections override initial curated selections, including an intentionally empty selection; retain deduplication and public approval boundaries.

## First bounded build checkpoint: brand journeys through to playback

1. Inspect current commit, working tree, existing Site and relevant ownership/handoffs. Reuse existing tests and evidence; do not assume the recorded release is still the newest one.
2. Exercise all four public brand journeys: navigation/search, page layout at mobile and desktop sizes, Watch Videos, selected cards, permanent watch page and library. Check optional section hiding, duplicate videos and brand attribution. Use approved public media only.
3. Verify actual hosted playback through the existing provider where access is available. Local catalogue or mocked browser success is not playback evidence. Diagnose recorded automated 403 responses without changing access policy or exposing private content. If provider access blocks acceptance, record the exact limitation and continue independent code fixes.
4. Fix concrete defects in owned code and integrate shared changes through Central Command. Check functional and visual behaviour locally before asking the owner to review anything.
5. For application changes run `node scripts/cloud-verify.mjs` using Node 22.13 or newer. Save evidence with explicit local/mocked/hosted provenance. Finish this bounded checkpoint with a handover; publish only validated source through the supported existing Site workflow under applicable authority.

Then take a separate checkpoint for brand contact/enquiry delivery, including actual routing and failure states. Do not send external test messages without the applicable explicit authorisation. Existing v106 validation did not verify real enquiry delivery.

## Recorded validation and limits

v106 passed identity/type/lint/build and all 84 test files, supplementary profile persistence checks and 16 browser observations (four brands at 320/390/768/1440). Evidence: `docs/testing/evidence/BRAND-MINI-SITES/`. Actual provider playback and enquiry delivery were not newly verified. Automated public GET requests returned 403. Do not call the platform launch-ready based solely on those local checks.

This handover is documentation-only; no application change, deployment or new full-suite run.

## Product direction and boundaries

Premium paid international video/social platform for firearms, hunting, fishing and outdoors, with verified real members and portrait short-form video. Keep the naming of short-form features undecided. Social/comments must be independent of Odoo; Odoo business-operation and verification options can be investigated separately. Read existing community/short-form/infrastructure handoffs before rebuilding anything. Prototypes are not evidence of production readiness or capacity for 100,000 users.

Proposed commercial model: TNGO receives 9% of tracked partner sales, customers receive 5% via a link or code. This was exploratory, with no tracking, discount, commission or partner payment system activated. Do not invent discount promises or add unsolicited labels.

Keep imports private by default, retain official/editorial separation and publication review, and keep Stripe test-only until explicit launch instruction. Preserve provider boundaries, secrets and existing data. Do not use unrelated AmmoSync or LOKD resources. Google Drive is read-only import material, not permanent delivery; preserve the repository's excluded-file rules.

## New-thread prompt

Continue the existing TNGO build from `docs/testing/HANDOFF-BUILD-CONTINUATION.md`. Exclude logo development. Start the bounded brand-journey and playback checkpoint, fix actual defects, preserve v106 functionality, and report real validation evidence. Read current repository/ownership instructions before editing. Do not rebuild from scratch or treat mocked checks as hosted acceptance.
