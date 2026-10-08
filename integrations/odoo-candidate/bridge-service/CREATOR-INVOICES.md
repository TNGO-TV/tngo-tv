# Creator invoice posting bridge

This is an explicit one-invoice VPS dispatcher. It composes the existing USD100 monthly Creator source, native Online20 data action and paired D1 posting receipts. It does not start a listener, scheduler or live payment flow.

## Split

The Worker owns committed provider source, immutable account/subscription identity, the prepared request, descriptor and paired confirmation. It exposes only prepare/read/confirm through `/api/internal/odoo/creator-invoices`. The HTTP entrypoint must authenticate a distinct dedicated commerce capability before accessing D1, reject Origin/query/content encoding and bound JSON to32KiB. The root integration owns that entrypoint.

The VPS owns the existing protected Odoo API-key callback, protected action/config descriptor and disk retry journal. The Odoo key is never supplied to the Worker. The fixed native transport speaks only the TNGo origin and scoped methods, without caller-selected model/method/context/URL.

The bridge verifies the exact installed action XMLID, pinned code hash, res.company model and system group, company1 test configuration and website1 company association twice before dispatch. The native action itself rechecks current tax/product/journal/account/customer configuration and owns rollback, locking and duplicate prevention. Descriptor files cannot enable an arbitrary server action by changing its numeric ID.

## Closed protocol

- prepare: `{operation:"prepare",invoiceId,descriptor}`. The descriptor has schemaVersion1, actionId, pinned actionCodeSha256 and exact test config. Customer email and name are built from the committed subscription identity; no caller customer object is accepted. First descriptor and request identities remain immutable across retries.
- read: `{operation:"read",invoiceId}`. Returns the durable request/descriptor, current source digest, prior confirmation and disposition. A changed source permits lookup-only recovery; it cannot create a fresh full-gross invoice.
- confirm: `{operation:"confirm",invoiceId,requestSha256,descriptorSha256,result,nativeEvidenceSha256,observedAt}`. The VPS provides only the minimal scoped native result and a digest of double-read evidence. The Worker checks exact request/account/config identity and current committed provider receipt at the atomic audit/outbox boundary.

The native transport never sees arbitrary Stripe responses. Posting requires already committed verified test-provider source. The native action creates/posts the accounting invoice but does not register payment. Posted/native-not-paid and provider-paid are distinct states.

## Retry and source changes

The protected journal is written before native dispatch. A lost native response is recovered by a scoped native lookup under the same request. A lost Worker acknowledgement retains the exact confirmation envelope on disk; retries reread current native scope before recovering it. If an unconfirmed envelope exceeds the freshness window, current native scope must be observed again before refreshing its attestation.

The final native invoice double-read follows configuration checks. Native journal, reversal, ledger legs, accounts, amount/currency/customer/company/site and marked account identity must still match. Native mutation is never concealed by a cached acknowledgement.

A provider refund/dispute arriving after native posting records `source_changed`; it does not erase the native invoice or claim cross-database atomicity. Payment registration and native credit-note operations remain separate implementation work.

## Build and invoke

Build the CLI with `node scripts/build-creator-posting-bridge.mjs`. The resulting `.sites-runtime/creator-posting-bridge/creator-invoices.mjs` accepts only:

`--origin https://tngo.tv --invoice-id in_... --descriptor-file /absolute/private/descriptor.json`

Optional token-dir and journal-dir are explicit protected absolute paths. The CLI reads the fixed commerce-token filename and existing VPS API-key path; it accepts no key argument or credential-path override. It rejects unsafe ancestry, symlinks, hardlinks, nonowner files and broad file modes; it does not repair permissions. The descriptor is owner-installed mode0600 under a private mode0700 directory. No descriptor, key, token or provider activation was installed by this source change.

## Evidence boundaries

Focused integration uses actual migrated SQLite, production services/client/dispatcher and explicit synthetic native transport. Separate acceptance executes authenticated JSON2 against the pinned disposable Odoo20 runtime, including exact metadata reads, native posting/renewal and both acknowledgement-loss boundaries. Root separately verifies the actual internal HTTP handler. No current SaaS action installation, real account creation, real invoice posting, real payment or deployment is claimed.
