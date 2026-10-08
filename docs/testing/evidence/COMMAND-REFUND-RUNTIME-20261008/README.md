# Protected refund runtime and native credit checkpoint

Verified source: e377b45041a6e2552d2eacab0d002a88a29c2dae. 3067 passed, one expected platform skip, zero failures. Type checking, lint and production build passed. Original acceptance is unchanged at 8/15.

Owner-only refund source capture now verifies the exact paid order, retained processed payment journal, original economic binding and current owner/mapping authority. Independent fixed native and Stripe reads bind the original paid invoice and complete refund history. Migration0067 retains immutable review/request/source identity and one unresolved refund per order; independent SQL tests preserve late-provider-failure recording. The68-migration rehearsal preserves96 prior tables and37 fixture rows. The owner refund journal/runtime/HTTP composition and native credit claim/apply are integrated. An explicit application credit-review journal and atomic accounting completion are continuing.

The customer registry now composes with the protected checkout runtime. The exact reviewed mapping revision is checked around native requests and within the atomic database batch. Eight additional race cases cover replacement/revocation around final paid writes, accepted payment operations, synthetic process replies and lost commit acknowledgements. Stable lost acknowledgements recover only the exact receipt; revoked mappings suppress the response. The tests use actual application composition and SQLite but inject native/provider effects.

Worker entry redirects known provider-return query parameters to the clean order URL before authentication and rendering, with private no-store and no-referrer headers. This makes no claim about platform ingress logging.

The private native refund primitive commits one immutable review and native child before dispatch. Its stable provider idempotency key, exact history checks, same-child binding, bounded missing-ID recovery and saved-ID GET support uncertain outcomes. Actual isolated Odoo20/PostgreSQL acceptance uses simulated Stripe effects and networking disabled. It does not create or reconcile credit notes automatically.

The first reviewed-runtime focused run had a duplicate exported declaration in the test helper; the preserved corrected run passes. The combined log covers the final source. The durable owner-reviewed refund journal, fixed transport runtime and owner-only HTTP factory are integrated. Native credit claim/apply passed isolated execution. Its application allocation/draft review and final accounting composition are ongoing; no current runtime activation, real provider execution, complete browser acceptance or deployment is claimed.

The VPS source backup restores the Git bundle to a separate bare repository, checks fsck and HEAD, compares every archive blob, preserves generated caches separately and checks prior backup receipt hashes. Production data, credentials, media bytes and provider state are outside this source backup.

The first protected-runtime test run failed because its fixture reloaded already exported domain declarations. The loader now reuses existing exports; the corrected seven runtime cases and four HTTP cases pass. Prior-credit regressions reproduce incorrect acceptance by matching aggregate totals; the corrected reader requires unique exact payment/credit linkage.

Next original acceptance queue after current Task12 composition: Task5 actual native booking lifecycle, then Task10 actual native recurring lifecycle. The preserved tenant metadata identifies interfaces but does not establish execution. An Enterprise execution runtime/source has not been found in the inspected TNGo test assets; website1 had no appointment types in the recorded read-only audit. Existing holds and tariff/fee terms remain unchanged.
