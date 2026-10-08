# Isolated Enterprise copy composition

Target fixed in source: https://tngo-tv-qa-20261008.odoo.com. Production transport/runtime are unchanged. New `createCreatorTestCopySubscriptionTransport` accepts only getApiKey/fetch/timeoutMs; `createCreatorTestCopyRuntime` adds the trusted DB dependency. The factories do not discover credentials, make calls at construction, create mappings, expose routes or perform native actions. They retain the closed eight-model read fieldsets, company1/site1 context, response bounds, redirect rejection, Clerk/account/owner checks and current mapping/source receipt guards.

Use ONLY a separate synthetic application database. Existing mapping/observation hashes do not encode Odoo database origin, so sharing production or another target's mappings/receipt storage would conflate native IDs. These modules are not wired into deployed application routes. An existing authorized Bearer credential must be injected privately; no credential has been supplied to this lane. Browser cookies are not a drop-in JSON2 credential. Never rewrite production transport URLs.

## Parent handoff received

Parent verified neutralization: invalid SMTP and neutralization-disable-emails server, custom servers off; 90/91 scheduled actions inactive, only internal auto-vacuum active; appointment reminders/mail queues/payment processing/subscription invoice and payment jobs inactive; 35 payment providers across four companies Live=No, manual entries unpublished/test mode; only fixed-price shipping. Parent authorizes existing-access synthetic native booking/subscription checks in company1/site1. Keep company3 and unrelated copied data untouched. Activation remains parent-owned, pending, with three-hour banner at observation; no fresh expiry assumed.

No native API call or native write has been made by this lane. Parent's existing authenticated browser task owns UI execution. The remaining app RPC requirement is an existing authorized credential plus isolated local fixture composition; do not create access or keys. Synthetic tests use injected fake fetch and SQLite only and are distinct from Enterprise execution evidence.

## Bounded native UI fallback, relayed through Command

Fixture prefix `TNGO QA Task10 20261008 UI01`. Create a new contact `<prefix> Customer` without email/phone/payment details; a service `<prefix> Monthly`, USD100, qty1, zero tax, recurring; a separately named monthly plan `<prefix> Plan` with period-end cancellation and no mail template; separate USD pricelist if needed. Confirm company1/site1 and actual policy controls. Record a mismatch rather than silently altering an existing shared plan/product/tax configuration.

Create one recurring quote/order with reference `TNGO-QA-T10-20261008-UI01-NATIVE-ONLY`. Record IDs and draft state; confirm through its actual supported UI action, then create first invoice without sending or collecting payment. Record invoice identity/state/residual, amount/tax/currency, period and linkage. Use a supported controlled next-cycle action only if it does not enable cron, charge, or change global dates; capture a distinct second period invoice and preserved first invoice. Otherwise mark renewal unexecuted. Request period-end cancellation only when actually supported; distinguish scheduled cancellation from final closure. Reload exact records after each action, inspect lost replies before retry and record duplicate counts.

Cleanup: preserve confirmed orders/invoices for QA evidence. Archive only new unused draft fixtures where supported; no deletion, copied-record changes, external effects or job activation. This native-only reference deliberately does not claim app mapping/receipt proof. App roundtrip requires its separate source-bound reference/mapping in isolated fixture storage.

## Verification state

Prepared focused synthetic runtime tests cover closed origin/scope, request/dependency mutation, credential/identity and mapping revocation, response errors/size/timeout, paired receipt replay and production-attributed response rejection. At source revision `84a29c75d997566f52d9aaf79107991d66ce65a1`, all 18 focused synthetic tests passed (zero failures/skips), exact-file ESLint passed and nonincremental TypeScript checking passed. Production transport/runtime remain byte-identical to `bbee1719`. Logs and exact source hashes are retained in `qa-composition-result.json`. No build/full-suite rerun was performed for this slice, no target calls were made, and no live Enterprise lifecycle pass is claimed.


## Latest availability handoff — copy-dependent actions paused

The parent reports that the copy became unavailable and disappeared from the manager during preview. The preview was attempted, no booking was submitted, and subscription checks never started. The cause is unknown; do not infer expiry or deletion from the earlier three-hour banner. The parent owns a read-only audit of the actual creation path. No replacement database, restoration, alternative setup, duplicate browser audit or production substitution is authorized by this handoff.

This lane has made zero calls to the copy and performed zero native subscription actions. The prepared composition remains unwired. Its 18 passing synthetic tests, scoped lint and type-check remain valid as isolated source evidence; they do not prove native execution or current copy availability. Copy-dependent actions are paused. Existing isolated implementation remains authorized. Acceptance remains 8/15 per the parent. See `COPY-AVAILABILITY-PAUSE.json`; earlier creation/neutralization reports are preserved as historical evidence.
