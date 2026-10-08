# Independent merchandise dispute reproduction

Target: 267c6c5009f4b89f7fd6b2fb27ef1f214fbc85c1

The actual merchandiseFixture and createMerchandiseCommerce service run against migrated local SQLite, synthetic native records and independent synthetic Stripe objects. No native/provider/account writes occur.

After checkout and a successful paid refresh, the saved order is version 6, status paid, paymentVerified true. USD minor-unit allocation is gross 5940, refund 0, platform 1069, participant 4871. Set the exact current charge disputed=true and refresh again. verifyMerchandiseStripePayment throws MERCHANDISE_STRIPE_PAYMENT_UNVERIFIED, but getOrder still returns the same saved paid status and allocation without a hold field. The before-probe.tap result 1/1 means this defect was reproduced. The full synthetic before/after DTO is retained.

Entry point: createMerchandiseCommerce.refresh in lib/server/merchandise-commerce.ts. The rejecting provider predicate is in lib/server/merchandise-payment-proof.ts. This differs from initial-payment negative tests because an earlier paid receipt is already persisted. Root owns the correction; no merchandise implementation was edited by this review lane.

Replay from the target source checkout:
TMPDIR=$PWD/.sites-runtime/tmp node --test /srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/docs/testing/evidence/MERCHANDISE-DISPUTE-INDEPENDENT-20261008/before-probe.mjs
