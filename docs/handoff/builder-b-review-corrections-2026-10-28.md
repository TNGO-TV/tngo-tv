# Billing review corrections — 28 October 2026

Status: corrected candidate; not merged or deployed. Strict raster and hosted authenticated acceptance remain open.

Source: `46e8336f23e33c3d1da10987ab6b81e0c81e448b`.

## Review findings 1–4

1. Worker authentication now recognises exactly the nine implemented billing API scopes. Existing webhook and unrelated paths keep their boundaries. A new regression executes the exported Worker authentication handler into the actual billing route with real migrated D1 and request-local customer context. Verified fixture identities receive records; signed-out requests receive ACCOUNT_REQUIRED. Clerk protocol responses are simulated; this is not hosted authentication acceptance.
2. Billing state is keyed by Clerk user and session. Switching identity remounts rows, forms, notices and pending state. Cleanup aborts reads; both reads and writes check the live Clerk identity before updating state or redirecting. Mutations include the editor account, which the route rejects with ACCOUNT_CHANGED if it differs from the verified request identity. The unconfigured-Clerk fallback keeps placeholders without private requests. Component browser checks reproduce account replacement, late reads, late checkout responses, form clearing and sign-out with no account reads. They use isolated simulated Clerk state and intercepted requests, never a fabricated hosted session.
3. Connect refresh and return URLs now both use `/channel-studio/settlements`. A migrated-D1 regression verifies the existing recipient mapping and both server-set URLs.
4. A Course Studio inherited header selector overrode the billing focus rule. The billing rule now uses the surface ID, retaining its existing global 3px token and accent. The final browser rerun passes arrow navigation and a 3px visible outline on all nine views.

## Verification

- Targeted native billing tests: 25 passed, zero failures or skips.
- Component identity-switch browser checks: five scenarios passed, no page errors.
- TV focus: nine views passed.
- Updated full-page captures: 27; no page errors, overflow or mapped geometry differences. Studio visuals still use the disclosed component harness.
- New application source forbidden-term scan: zero hits.
- Full cloud verification on the source commit above: type-check, lint, production build and all 1,763 tests passed; zero failures, skips, cancellations or todo.

## Review findings 5–6: still open

Strict raster comparisons remain nonzero at all 27 sizes. Matching geometry does not pass the strict raster gate. The updated receipt is included without changing its threshold or using screenshot images as the implementation.

No existing authenticated customer/recipient browser session is available to this workspace. The candidate has not been merged into the only hosted site, and the build plan reserves integration merges for Review. No hosted Stripe/Connect journey or actual protected-route screenshot is claimed. No people, prices, media or sessions were fabricated to manufacture acceptance.

[Updated evidence](../testing/evidence/BUILDER-B-20261028/) · [Original frame links and implementation](builder-b-billing-2026-10-27.md)
