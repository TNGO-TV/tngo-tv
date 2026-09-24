# TNGo transition checkpoint — 24 September 2026

The existing Site now reports **https://tngo.tv** as its live URL, with custom hostname and SSL active. **v86 remains deployed.** This task refreshed the existing hostname activation; it did not edit DNS or publish new application source. Both domains returned HTTP200 to curl HEAD; earlier Python GET probes returned403. This is not real-account or full hosted acceptance.

## Local candidate

Based on 6d18b77 in the designated Central checkout. Changed display text to TNGo throughout public, Academy, account and Studio interfaces, metadata titles, install manifest and offline/recovery pages. Removed TV badges; header uses a text wordmark. Updated default homepage copy and offline-cache version. Updated existing brand assertions and cache-upgrade expectations. Retained existing artwork, identifiers, immutable legal revisions, provider origins and contact destinations until their replacements are working. Persisted homepage content may retain old labels and needs an editorial update at release.

Full `node scripts/cloud-verify.mjs` passed: Site identity, type-check, lint (67 warnings, zero errors), production build and **469 tests**. Built local browser runner passed **18 checks**, including age entry, focus, enlarged text and policy revision behavior. Browser external requests were blocked; bindings were simulated. A temporary external Playwright install restored the test dependency; application lockfile unchanged. No real-account test was performed.

Evidence: `evidence/tngo-transition-20260924/cloud-verify.log`, `browser.log`, `browser/built-browser.json`, `browser/age-enlarged-390.png`, `provider-state.json`. Early failing branding assertions were fixed; the final log is the passing run.

## Deliverables and blockers

- `docs/transition/TNGO-DOMAIN-AND-MAIL-20260924.md`: observed DNS, ordered Clerk/provider/canonical/redirect cutover, rollback, Zoho setup and operations-centre scope.
- `docs/transition/MUX-ASSESSMENT-20260924.md`: sourced stack-specific research, pricing example, Data-first recommendation, Video/DRM/live/caption options, adapter design and pilot acceptance.
- Requested Zoho addresses: operations, sales, info, support, brands, creators, content, privacy and copyright @tngo.tv. Owner is adding Zoho. No MX records currently present; no mailboxes/aliases created. Need tenant verification, MX/SPF/DKIM values and recipient assignments.
- Available Cloudflare Wrangler OAuth reads the zone but DNS API returns403/code10000. Available OAuth scopes do not include DNS edit. Need securely supplied zone-scoped DNS-edit credential; owner has already authorized changes. No token should be pasted into chat.
- Clerk primary remains tngotv.com. Do not switch until its DNS/key/social-callback migration can be completed together. Canonical URLs, Stripe test redirects, Drive/YouTube callbacks, Stream existing/new-asset origin restrictions and public emails require coordinated follow-through.
- Mux remains research only: no account activation, API key, upload, new billing or analytics installed.

## Next bounded Central task

Read this handoff and the transition runbook. Confirm current source and active Site. Complete DNS-capable credential setup and Zoho tenant setup, then stage Clerk and provider changes before canonical cutover. Verify new-domain sign-in/account/learner video and old-domain continuity before releasing the branded candidate. Release only through existing Sites workflow and retain v86 rollback reference. Do not redirect callback POSTs indiscriminately.

Continue Accounts/Studio receipt-adapter work from `NEXT-RUN-PROMPTS-POLICY-PERSISTENCE.md`: shared service exists, mounting and Legal activation remain outstanding. Real-account, provider/device, recovery/alerts and final acceptance gates remain open. Do not label this checkpoint site completion.
