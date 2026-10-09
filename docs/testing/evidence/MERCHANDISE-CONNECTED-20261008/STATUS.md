# Connected merchandise setup

Actual fixed replacement UUID aff2f581-1fb0-4b2d-b93a-286a0c4386bd was authenticated before/after all setup. Existing secure API authority was reused. Existing vetted delivery module imported without dependencies: private unbound administrator-group5 action1539, choose.delivery.carrier model5801, manual sale.order fields31731(testboolean)/31733(receiptJSON). Installed source trimmed SHA256 7ae3eaecd30002638edc7b92a084a3974e47735be9be4e6bd90c7c0371edef2e matches the existing bridge. No delivery action/customer journey has executed yet. Imported schema is retained for the authorized connected journey; no restoration mutations.

Correction: payment.provider.state is absent, but existing merchandise XML actions and closed application transport ALREADY use active/is_live. The diagnostic query was stale; there is no evidence requiring a source compatibility patch. Earlier generic source mismatch inference is superseded.

Exact remaining dependency effect: payment_stripe module1009 is uninstalled; provider21 currently code=none, active=true, is_live=false, is_published=false, methods=[]; payment.post_processing_cron19 active=false. Official Odoo20 payment_stripe post_init_hook calls payment.setup_provider, then payment.provider._setup_provider. It activates default payment methods, copies providers to other eligible companies, and calls _toggle_post_processing_cron, which enables the existing processing cron when a provider is installed. base_import_module installs missing dependencies using button_immediate_install. Thus importing the checkout dependency chain would enable cron19. This conflicts with the explicit no-jobs boundary; no Stripe module import, credentials, provider activation, webhook, payment or cron changes were attempted. Do not transiently enable then restore.

Official sources inspected (hashes retained separately):
https://raw.githubusercontent.com/odoo/odoo/20.0/addons/payment_stripe/__manifest__.py
https://raw.githubusercontent.com/odoo/odoo/20.0/addons/payment_stripe/__init__.py
https://raw.githubusercontent.com/odoo/odoo/20.0/addons/payment/models/payment_provider.py
https://raw.githubusercontent.com/odoo/odoo/20.0/addons/base_import_module/models/ir_module.py

Connected unpaid next step: shared cart/order/delivery HTTP composition with dedicated UUID-bound SQLite, real JSON2 gateway and exact installed delivery descriptor. Native fixture catalogue search returned no company1/site1 published stocked products. A new isolated synthetic product/carrier/customer/inventory fixture is required for the actual physical delivery journey; existing copy business records need not be changed. Any temporary copy fixture publication must be recorded/restored explicitly. This is not live browser/Clerk or payment acceptance.


## Connected private unpaid delivery result

The shared customer cart/order HTTP handlers now completed the real private-copy draft/rate/confirmation journey with dedicated durable SQLite and the fixed-copy JSON2 transport. Native order27 remains draft, subtotalUSD50, deliveryUSD5, totalUSD55, tax0; exactly one native private delivery action1540 ran. Native final readback shows receipt present and no transactions, invoices or pickings. Private products2887/2888 and carrier2 remain unpublished; private stock10 and fixture records are retained for the authorized continued test journey. Existing copied business records were not modified. No payment/fulfilment/job/mail effect occurred; provider21 stillnone/uninstalled/notlive/unpublished and cron19 stillinactive.

New private-copy gateway independently attests the fixed UUID, checks exact synthetic product/carrier/customer/shipping/pricelist identities, and accepts actual unpublished fields. The existing production factory remains publication-gated. Separate private action module preserves original action1539, restricts to the same UUID and durable fixture XMLIDs, and retains admin group5, native locks, receipt replay and full amount/scope checks. Application transport uses the closed fixed-QA JSON2 contracts.

The first run completed the actual native action and receipt, then the acceptance script incorrectly expected another applied confirmation to return200. The real handler correctly returned409 DELIVERY_CHANGED. That failed result is retained. A read-only continuation against the SAME SQLite/nativeorder verified that the duplicate remained refused, a GET retained the quote, a second controlled account received403, no payment operation exists, and the native action count remained1. No new order or native confirmation was issued for this correction.

Authentication is explicitly controlled existing test Clerk ingress, not an external Clerk/browser login. This proves actual native/app-storage/shared-HTTP unpaid delivery, not paid checkout, invoice, fulfilment, refund, hosted deployment or complete Task12 acceptance. Focused65checks, types and lint passed. Last full canonical still applies only to820b4982264952779fb7d37b901dd7f0c898bf33.


## Fixture restoration after acceptance

Restoration is now verified on the same authenticated UUID. Synthetic native order27 was cancelled through its native action; quant1 was adjusted from10 to0 with reserved0; products2887/2888, carrier2, pricelist6 and partners63/64 were archived. Publication flags remainedfalse throughout. The accepted native receipt, cancelled order, adjustment history, private actions/schema, XMLIDs and immutable application evidence are retained. No records were deleted and no copied business records were changed. This supersedes the earlier temporary retained-active fixture state. A future paid acceptance must explicitly prepare its own current fixture/mapping rather than treating this historical quote as a live cart.

STRIPE-DEPENDENCY-DECISION.json is the single exact read-only effect package. Standard installation would modify provider21, activate card and its brands, copy Stripe providers into companies2/3/4, and enable root postprocessingcron19. Observed company1 eligible transactions=0 at01:25UTC does not prove zero across other companies or prevent later work. No supported throughout-install suppression is demonstrated. No installation, job, provider credential or payment activation was attempted.
