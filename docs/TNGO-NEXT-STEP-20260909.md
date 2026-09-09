# TNGO next-step checkpoint — 9 September 2026

## Current state

Continue the existing TNGO task and application. Receipts: START-ENGINES-20260909/05-tngo-tv.md and TNGO-PRODUCT-MOBILE-20260909. These were steering, not restarts. Do not rebuild completed pricing/moderation/private-media foundations or recreate Clerk.

- Public **Version 58** deployed successfully, environment **14**.
- Deployment: `appgdep_6aa19f60ecac81918814c06fab7d03ca`.
- Version: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_929a2c5c05248191ac80b8b5a781a67a`.
- Native source: `d0ca62def4b9d9e501cd670c0b1518c840693ba3`; development code commit `5b4600d` after `da7338e`. Later documentation-only checkpoint commits may follow.
- Validated archive: `/tmp/tngo-product-release-final.tar.gz`; provider content hash `sha256:519c83224eab2ca3ac6d487c56724de5f89d767e50ccabc839e52e92b93a1240`.
- All 227 tests plus typecheck, lint (warnings) and build passed. Log `/tmp/tngo-product-final2-verify.log`.

## Clerk is activated, not pending setup

Same approved application `app_3J5FDk6kQfWbfofchl1ZticbuWz`, production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4`, domain `tngotv.com`. DNS, SSL, email domain and Google configuration verified. Owner explicitly keeps Google restricted to test users.

Owner completed registration: `user_3J6HradogCkN3olu3AaC47R4fTt`, verified primary email zenas.capetown@gmail.com, not banned/locked. Existing active organization owner membership was read and confirmed. Exact subject binding and activation are now hosted, preserving unrelated settings. Production browser session showed Platform owner, Studio inventory and Academy Studio access 200; sign-out returned account API 401. No reset or blanket role promotion occurred.

## Product milestone

Read `docs/product-mobile-20260909.md` and its final evidence addendum. Watch now has a durable channel-discovery route. Mobile primary navigation, media controls, fullscreen fallback, retry, channel partial/empty/error handling and searches/filters were repaired. Final narrow homepage correction fixes min-content/grid overflow. Source-based old tests were updated for intended routes and accessible markup; opt-in browser regressions are under scripts/acceptance.

Browser evidence and screenshots: `/tmp/tngo-product-evidence`. Chromium desktop emulation is not physical iPhone/Android acceptance. Preserve this distinction and Google test-user restrictions.

## Precise private-media hold

Authenticated production created private draft `programme_academy_d7d07aa2-be8c-4cfc-9cf6-7db9a116612a`, labelled Private technical media acceptance September 9. It is not a real instructional course and must never be published.

Reservation `academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb`, asset `asset_ad47aaef-2dab-4ab4-a58e-6b987f30e512`, request key `technical-video-20260909-owner`: real database reservation succeeded, provider provisioning failed before a validated upload URL/UID returned. Status is provisioning; provider ID is null. No bytes were sent, no processing/review/attachment/playback claimed. Do not retry with a new idempotency key. A generated 19,159-byte silent WebM technical clip was prepared in the browser only.

Existing Stream token is write-only in hosted settings, and no direct Cloudflare management session is available. Owner/provider operations must inspect the Stream account for a reservation named for the exact asset and confirm the direct-upload request/entitlement before recovery. The response did not preserve enough detail to distinguish transport, provider rejection or malformed response; do not invent a specific permission error. Version 58 now gives an actionable 503 instead of generic 500 for future ambiguous failures and preserves reservation idempotency; new regression test proves no duplicate provider call.

Technical processing is not automated content classification. No classifier is connected. Human media review and course publication remain separate mandatory controls. Stripe remains test-only; no live charges or payouts.

## Legal and continuation

Legal CURRENT-HANDOFF.md and IMPLEMENTATION-HANDOFF.md were read. Product corrections were delivered as a separate file to its workspace; drafts remain drafts. Keep USA-facing direction, unknown incorporation/state coverage and unsettled commercial terms explicit.

Continue from actual public behavior. Do not end at a login-only plan, repeat setup approval, publish private fixtures, or borrow AmmoSync/LOKD resources. Complete remaining real-device, course-content and provider-dependent acceptance honestly without inventing catalogue records.
