# Merchandise shipping checkpoint — 2026-10-08 10:44 UTC

Implemented in the existing VPS template checkout on top of invoice checkpoint 2a8f7ca68d8ef1dda9306b605a14e308f752f047. This is an additive Task 12 implementation, not a new catalog or application.

## Behavior

Physical native draft orders now show an explicit delivery-selection state. They expose no complete total or payment checkout until an exact native rate has been reviewed and applied. The existing approved public product, account, company, website, USD pricelist and stock checks remain authoritative.

Account-scoped delivery controls load carrier choices, obtain the rate through the native delivery wizard, require explicit customer review, and reconcile an ambiguous confirmation without reissuing the native write. They preserve the existing palette and layout. Clerk account/session changes unmount the private order and ignore a delayed response.

Migration 0059 adds shipping state and event receipts alongside existing merchandise orders. Version/operation-token comparisons and request-unique final audit assertions guard transitions. Applying shipping and adopting the final native quote share one SQLite batch; ignored audits roll back both. A native create, wizard create or confirmation acknowledgement can be recovered without duplicate native creation. If there is no evidence that an ambiguous native operation committed, the order remains pending rather than inventing a successful result.

The optional guarded Odoo addon implements one locked native transaction around recalculation and the existing wizard confirmation. It requires a test-order marker, exact native scope, native revisions plus normalized order/address content fingerprints, and the exact selected price. A confirmed native receipt is bound to the local audited operation and request fingerprint. A typed rejection is emitted only after native savepoint rollback; post-write errors stay ambiguous. Current native address fingerprints are also bound to checkout review.

## Verification

- node --test tests/merchandise-*.test.mjs: **110 passed, 0 failed, 0 skipped**, including 27 new shipping cases.
- python3 tests/odoo_merchandise_delivery_guard_test.py: **10 passed**. Executes actual addon methods with explicit offline ORM/savepoint stubs.
- TypeScript --noEmit --incremental false: passed.
- Focused ESLint: passed.
- npm run build: passed. Existing vinext route classification warnings remain; this is not full deployment acceptance.
- Shipping browser mode: **6 journeys passed**, no browser errors, using actual components, same-origin handlers, migrated SQLite and synthetic native transport.
- Existing merchandise/invoice browser mode: **7 journeys passed**, no browser errors.
- Desktop 1440px and mobile 390px screenshots inspected. No horizontal overflow. Native/internal identifiers are absent from the rendered content.
- git diff --check: passed before checkpoint staging.

Coverage includes unconfigured confirmation, exact native rate/totals, account switches, stale versions, forged prices, native currency/address/carrier scope, same-second content changes, native receipt substitution, competing claims, lost acknowledgements, post-confirmation ambiguity, native payment already started, audit rollback, and address changes before checkout.

The browser harness composes real application code and handlers. Catalog and Clerk ingress are explicit fixtures; no live provider or native Odoo order is used. The Python harness does not prove real Odoo/PostgreSQL locks, installation compatibility or external carrier behavior.

## Integration

- Apply 0059_merchandise_shipping.sql after root integrates Media's 0058.
- Exact Drizzle mapping is saved in 0059-schema-appendix.ts.txt. Root owns db/schema.ts, the central migration journal and combined migration rehearsal.
- Source has no package-version, shared navigation, global CSS, subscription billing, appointment, Flares or Academy-category changes.
- Native source lives under integrations/odoo/addons/tngo_merchandise_delivery. Runtime remains unconfigured; guardedMerchandiseDeliveryBridge is explicit opt-in source wiring.
- Native metadata evidence here is read-only fields_get output; it does not establish native execution or addon installation.

## Native acceptance still required

Install and execute the addon on a compatible isolated Odoo 19 / PostgreSQL development environment, verify its real JSON-2 contract, field/rounding serialization, concurrent locks, commit/reply loss and rollback. Then configure the protected transport with exact account-to-partner and approved USD pricelist mappings and a test carrier/provider.

The existing Odoo Online tenant is not an assumed Python-addon host. Official Odoo documentation directs custom modules to compatible Odoo.sh or self-hosted deployments; Online minor-version compatibility and hosting/subscription must be established separately. The addon README records the practical route and primary sources. No API key was printed or copied, and no native install, order, charge, dispatch, message or production deployment occurred.

This checkpoint completes this shipping source increment and its isolated acceptance. It does not mark Task 12 or the full 15-task build complete. Native provisioning/real acceptance, broader fulfillment operations and any remaining product acceptance continue under the parent plan.

## Newly identified provider compatibility correction

After this shipping verification, Commerce's protected metadata audit established that the installed native payment.provider exposes active/code and **does not expose state**. Its current code choices are none/custom; a Stripe extension is not represented. The existing merchandise payment readiness method still requests the older state='test' contract. That method remains incompatible with this installed schema and cannot establish test-mode authority here.

The next source correction will use native active/code solely for native provider identity and independently verified provider test-mode/payment evidence. This shipping checkpoint does not claim native checkout compatibility or enable a provider. It does not infer test mode from active, code, or a customer flag. The separate callback-driven native checkout bridge also remains unconfigured.

Commerce audit reference (read-only, separate lane): docs/testing/evidence/ADVERTISING-ACCOUNTING-20261008/native-provider-state-fields.json and native-provider-account-metadata.json in the commerce checkout. Current installed native schema is reported there as Odoo20; the guarded shipping addon source targets Odoo19 and must be ported/verified on whichever compatible staging major is chosen before installation.
