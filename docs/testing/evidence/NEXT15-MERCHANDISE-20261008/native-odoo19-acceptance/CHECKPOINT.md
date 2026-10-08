# Actual Odoo19/PostgreSQL guarded delivery acceptance — 8 October 2026

The existing VPS image odoo:19.0 was verified as Odoo19.0-20260908, image sha256:144175ec0039d52daff1d79f7e51c9281ca3c98b96c830feb49d09764a9f5d7c. PostgreSQL16 and a new synthetic database were isolated on an internal-only Docker network with no published host ports. The addon source was mounted read-only. Odoo was bounded to2GB/2CPU and PostgreSQL512MB/0.5CPU. No SaaS tenant credentials or data were used.

The actual addon installed with its native dependencies. Eight real TransactionCase journeys passed, zero failures/errors:
- Apply native delivery, exact replay, then changed address/rate re-selection with one replaced delivery line and preserved earlier receipt.
- Changed address contents reject.
- Changed order-line contents reject.
- Changed native rate rejects.
- A rejection after native button_confirm rolls back the delivery line and receipt.
- Nonadministrator request rejects.
- Foreign account request and missing explicit test-order marker reject.
- A real native draft payment transaction blocks delivery mutation.

These are real Odoo ORM/PostgreSQL methods and savepoints. The first run exposed a test fixture missing required payment_method_id. The second fixture used the default active filter, which excluded the installed inactive card method. The fixture now reads that inactive method explicitly without activating a provider; both failure logs are preserved. No addon production-source change was needed to pass.

A separate real two-transaction test committed synthetic fixture data only in the disposable database. It observed PostgreSQL transactionid Lock waiting while the first guarded confirmation was uncommitted. The competing operation received SQLSTATE40001. After retry on a fresh transaction it was rejected with the conflicting operation key. Replaying the original receipt stayed idempotent, with exactly one delivery line and USD55 total. See concurrency-result.json and native-concurrency.log.

All three exact ID-verified test containers, their anonymous volumes and the owned internal network were removed; absence was verified at2026-10-08T11:44:22Z. Unrelated services were not modified. Runtime and cleanup proof are saved separately.

Reproduction sources:
- integrations/odoo/addons/tngo_merchandise_delivery/tests/test_delivery_guard.py
- scripts/acceptance/odoo-delivery-concurrency.py
- second-run-command.json and concurrency-command.json record exact bounded container commands. They require a newly created isolated PostgreSQL database; neither command points to the SaaS tenant.
- The concurrency script refuses any database name other than tngo_native_delivery_acceptance.

Limitations: actual native methods/SQL concurrency are accepted on this isolated Odoo19 executor. Current SaaS metadata reports Odoo20; its compatibility, addon hosting/install, configured protected transport, JSON-2 authenticated roundtrip, actual payment-provider execution and shipment dispatch are separate. No payment, refund, provider enablement, stock reservation, delivery dispatch, outbound message or production deployment occurred.
