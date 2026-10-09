# Existing native artifacts for review

No installation or configuration was performed. existing-native-artifacts.json lists exact tracked manifest, initializer, field XML and action XML SHA256 hashes, declared dependencies, field types and pinned action-code hashes.

Task5 package: integrations/odoo/online/tngo_booking_operations_online. Dependencies: existing appointment and website apps. It defines only four calendar.event receipt/test fields and two administrator-only unbound/unpublished actions. The actual replacement lacks all six required artifacts. Type1 is currently archived/unpublished, max_bookings is1 where the current action requires0, and resource1 has no company where the current action requirescompany1. Those configuration/contract differences are separate from installation.

Task12 packages, in dependency order: tngo_merchandise_delivery_online, tngo_merchandise_checkout_online, tngo_merchandise_processing_online, tngo_merchandise_completion_online, tngo_merchandise_refund_online, tngo_merchandise_credit_online. Existing base dependencies are delivery, website_sale, payment_stripe and sale_stock. Together these define the seven sale.order test/receipt fields and nine restricted native actions enumerated in the manifest. Require exact existing base.group_system restriction, no public/bound action, exact model/record IDs and code hashes. No users, role grants, provider activation, cron or mail activation belongs to this review package.

These were validated in the saved pinned local Odoo20 import/runtime evidence; that does not prove compatibility with this Online replacement. The replacement's payment.provider.state field is absent. Importing these packages alone cannot fix that API/model mismatch and is not a justified next payment execution. Native compatibility must be reconciled before any test payment/refund effect.

Current no-add-fields/no-create-actions direction remains in force. This package is concrete review material, not a permission request or an instruction to install. Keep production, existing copied business records, provider neutralization, and the already-cancelled event unchanged.
