# Checkout preparation checkpoint — 8 October 2026

Implemented optional fixed native preparation action and protected JSON-2 composition, without activation. Creates exactly one native draft transaction under the shared order lock; verifies accepted snapshots, latest reviewed delivery selection and native test provider/card method. Persists exact replay evidence atomically with the native transaction. The adapter validates fingerprints, descriptor/source identity and response shape, captures request bytes before awaiting, and never automatically retries an ambiguous native action.

Validation:
- Complete merchandise family before final carrier consistency hardening: 238 tests passed, zero failed/skipped (focused-first.log).
- Final changed checkout/JSON-2 scope after hardening: 52 tests passed, zero failed/skipped (final-focused.log). Python fixture contains 16 cases, including rollback, replay, authority/scope and stale delivery selection.
- Scoped ESLint passed (empty lint.log).
- Typecheck has only the inherited Creator invoice route dependency on missing lib/server/creator-posting-bridge. No checkout type errors. Whole lane build/full verification is not claimed.
- Actual pinned Odoo20 module installation and safe_eval execution passed in synthetic, network-disabled PostgreSQL16 acceptance. Native transaction creation, lost-reply replay, price rejection, physical delivery then checkout, delivery rejection afterward and concurrent checkout exclusion passed (native-third.log).
- Prior native-first.log/provider XML identifier mismatch and native-second.log/actual LockError expectation are retained. These were acceptance-fixture fixes, not fabricated native success.

No provider was contacted; no real tenant action or deployment occurred. Original Task12 full checkout/browser/invoice/refund/fulfilment acceptance remains unfinished. Native Stripe processing returns client_secret/return_url; no hosted URL is fabricated. Receipt/snapshot validation is not protection against an administrator changing private Odoo evidence. Booking Enterprise Appointment availability remains separate.

This checkpoint is an integration handoff, not a stop gate. Native checkout preparation is independently usable as a protected primitive; existing public checkout composition still needs a supported payment-processing flow and independent test-provider verification.
