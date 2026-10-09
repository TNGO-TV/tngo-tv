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
