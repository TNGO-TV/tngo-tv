# Online delivery action independent review — 8 October 2026

Reviewed frozen source 20aa382fb92cdcdac1477f4b3b66d4edf3c576d7 and correction 7a854b7adf6b7c534ad4038d5fed5cde0b4b617f. No implementation or tenant files were changed by this review.

The original actual XML action accepted five synthetic post-native-confirmation mutations: order customer, company, website, currency and state. It then stored an applied receipt. Its final assertion checked the delivery line/carrier/address but omitted the complete order scope. This is an offline native-method fault injection, not evidence that the actual Online method performs those mutations or that all mutations satisfy its native constraints.

The correction revalidates complete order/wizard/payment scope after native confirmation, preserving the reviewed state, before saving the receipt. The unchanged five independent probes now reject with NATIVE_DELIVERY_ORDER_CHANGED and store no receipt. Source bytes were checked against the fixed commit. The original probe deliberately still labels its original candidate; after-verification.json binds its execution to the corrected source hashes.

Independent runs:
- Frozen original: 12 canonical action cases pass; the five added probes reproduce the missing postcondition.
- Corrected source: 13 canonical cases pass, including 16 post-confirm mutation subcases.
- Exact preserved official Odoo20 opcode/name validator passes both versions and rejects all three forbidden negative controls.
- Five unchanged independent probes reject on the correction, no receipt stored.

Evidence is in evidence/ONLINE-DELIVERY-INDEPENDENT-20261008. The two fixture modules execute actual XML source with a synthetic ORM-shaped transaction/locking harness. This does not establish actual Online20 import/runtime/row-lock/concurrent transaction acceptance, payment-provider compatibility or deployment. No live data, credentials, install, native action invocation or provider changes occurred.
