# Odoo removal — owner-executed runbook

TNGO D1 is the system of record; Odoo removed from Academy. Shop, instructor bookings and creator settlements remain in source behind `ODOO_ENABLED=false` (default). No Odoo customization is installed or removed by this PR.

This is a repository inventory, including historical diffs, not proof that a field or module was ever installed in a particular database. Confirm each match in the intended database before removal. Production and each test copy are separate inventories. Never run the retained Odoo installation/acceptance scripts as cleanup.

## Before removing anything

1. Keep `ODOO_ENABLED=false`; verify Academy catalogue, free/paid enrolment, progress, quiz, certificate and applications on the test site using D1. Map old lesson identifiers explicitly through `lessons.legacy_odoo_id`; unresolved private additions stay archived in their old tables. No course or entitlement import is automatic. Existing purchases must be reconciled before a customer migration.
2. Owner/Dot takes the required VPS-only source and live-data backup, exports retained accounting and Academy records, and verifies restoration to an isolated copy. Record the database identity and backup receipt. This runbook does not authorize deletion of live data or change backup scope.
3. Export the custom field values and automation definitions listed below from the intended Odoo database. Preserve invoices, payments, orders, contacts and legally required accounting records; deleting TNGO customizations is not deleting business records.

## Exact UI removal sequence

Enable developer mode in **Settings → General Settings → Developer Tools → Activate developer mode**. Menu wording can vary by installed Odoo version; use the model/external ID below to identify the exact record rather than numeric IDs.

1. **Settings → Technical → Automation → Automated Actions**: filter by the TNGO module/external IDs below and by code containing `x_tngo_` or `x_mux_`. Export the matches, then deactivate them. Do the same under **Scheduled Actions**. Do not deactivate unrelated Odoo jobs.
2. **Settings → Technical → Actions → Server Actions**: identify each action below by External ID (developer menu → View Metadata). Export its code and bindings. Remove any Automated/Scheduled Action references first, then unbind/deactivate the TNGO action. Prefer module uninstall for module-owned records.
3. **Apps**: remove the default Apps search filter if necessary, search the exact technical module name in the module inventory, open its menu → **Uninstall**. Review the uninstall preview, including every dependent module and affected record count. Stop if it includes retained accounting/business data; restore/check in the isolated copy and have Odoo support resolve the dependency. Uninstall dependent TNGO modules before their shared field modules. Do not merely delete an `ir.module.module` row.
4. **Settings → Technical → User Interface → Views**: search references to each remaining custom field. Remove only TNGO custom/inherited view fragments after exporting them. Check saved filters and Server/Automated Actions for those field references too.
5. **Settings → Technical → Database Structure → Fields**: search **Field Name** for each exact identifier in the inventory (not its display label). Confirm **Model**, **External ID** and custom/manual status. After module uninstall, delete only orphaned manual TNGO fields whose remaining references have been removed. Module-owned fields must be removed through uninstall, not forced from this screen. Never remove native fields with similar names.
6. **Settings → Technical → Database Structure → Models**: remove only genuinely custom TNGO models after their records, access rules, menus and views have been exported and removed. Do not delete native `slide.channel`, `slide.slide`, `slide.question`, `slide.answer`, `sale.order`, `account.move`, `res.company`, `calendar.event` or `crm.lead`. Python `_inherit` extends these native models and is removed by uninstalling the TNGO addon.
7. Re-open the affected native Odoo screens, inspect the Technical lists for residual references, and compare record counts with the export. Re-run Academy tests with Odoo disabled and record the results. Restore the isolated backup if any dependency fails; do not improvise a destructive SQL fix.

## Downgrade after cleanup

The owner signs into the Odoo customer account that owns the subscription, opens **My account → Subscriptions**, selects the database's subscription and requests the **Custom → Standard** downgrade for the next permitted billing date. If no downgrade control appears, open an Odoo support/account-manager request with the subscription/database identity and request removal of Studio/custom-code/API entitlements after the customizations above are gone. Ask Odoo to confirm the effective date and revised recurring amount in writing. Removing code or disabling our flag does not itself change a paid contract. If leaving Odoo entirely, export and reconcile retained business records, then request non-renewal/cancellation rather than deleting the database first.

Reference: [Odoo apps/module uninstall documentation](https://www.odoo.com/documentation/20.0/applications/general/apps_modules.html). Official Odoo 19 documentation/pricing pages were unreachable during this run; verify account-specific downgrade controls with Odoo support. No subscription or live database was accessed.

## Custom fields and historical identifiers

`base.model_res_company` identifies `res.company`; `account.model_account_move` identifies `account.move`; `sale.model_sale_order` identifies `sale.order`; `calendar.model_calendar_event` identifies `calendar.event`. The table records defining model XML references when available. Entries marked “reference/history only” need confirmation in Technical → Fields, not blind deletion.

| Field | Defining model reference | Repository evidence |
|---|---|---|
| `x_mux_asset_id` | reference/history only | `Git history (--all)`; `docs/academy-odoo.md`; `lib/server/odoo/mappers.ts` (+4 more) |
| `x_mux_playback_id` | reference/history only | `Git history (--all)`; `docs/academy-odoo.md`; `lib/server/odoo/mappers.ts` (+6 more) |
| `x_tngo_booking` | reference/history only | `Git history (--all)`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/import-readback.mjs`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/install-corrected.mjs` (+4 more) |
| `x_tngo_booking_` | reference/history only | `Git history (--all)`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/final-native-readback.mjs`; `lib/server/odoo-booking-json2.ts` |
| `x_tngo_booking_cancellation` | `calendar.model_calendar_event` | `Git history (--all)`; `docs/testing/evidence/APPOINTMENT-ENTERPRISE-PLAN-20261008/PLAN.md`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/cancel-capacity-readback.json` (+21 more) |
| `x_tngo_booking_request_key` | `calendar.model_calendar_event` | `Git history (--all)`; `docs/testing/evidence/APPOINTMENT-ENTERPRISE-PLAN-20261008/PLAN.md`; `docs/testing/evidence/BOOKING-CONNECTED-20261008/connected-paced-v2.mjs` (+19 more) |
| `x_tngo_booking_reservation` | `calendar.model_calendar_event` | `Git history (--all)`; `docs/testing/evidence/APPOINTMENT-ENTERPRISE-PLAN-20261008/PLAN.md`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/cancel-capacity-readback.json` (+19 more) |
| `x_tngo_booking_test` | `calendar.model_calendar_event` | `Git history (--all)`; `docs/testing/evidence/APPOINTMENT-ENTERPRISE-PLAN-20261008/PLAN.md`; `docs/testing/evidence/BOOKING-CONNECTED-20261009/final-native-readback.json` (+28 more) |
| `x_tngo_checkout_preparation` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+8 more) |
| `x_tngo_checkout_processing` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+15 more) |
| `x_tngo_checkout_recording` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+4 more) |
| `x_tngo_creator_account` | `base.model_res_partner` | `Git history (--all)`; `docs/testing/evidence/CREATOR-BRIDGE-INDEPENDENT-20261008/bridge-boundary-probe.mjs`; `docs/testing/evidence/CREATOR-NATIVE-POSTING-20261008/stale-before-action.xml` (+17 more) |
| `x_tngo_creator_invoice_id` | `account.model_account_move` | `Git history (--all)`; `docs/testing/evidence/CREATOR-NATIVE-POSTING-20261008/stale-before-action.xml`; `docs/testing/evidence/CREATOR-NATIVE-SETTLEMENT-20261008/posting-before-credit-reference-fix.xml` (+13 more) |
| `x_tngo_creator_lock_revision` | `base.model_res_company` | `Git history (--all)`; `docs/testing/evidence/CREATOR-NATIVE-SETTLEMENT-20261008/posting-before-credit-reference-fix.xml`; `integrations/odoo/online/tngo_creator_billing_online/actions/post_invoice.xml` (+4 more) |
| `x_tngo_creator_posting_receipt` | `account.model_account_move` | `Git history (--all)`; `docs/testing/evidence/CREATOR-NATIVE-POSTING-20261008/stale-before-action.xml`; `docs/testing/evidence/CREATOR-NATIVE-SETTLEMENT-20261008/posting-before-credit-reference-fix.xml` (+12 more) |
| `x_tngo_creator_settlement_config` | `base.model_res_company` | `Git history (--all)`; `integrations/odoo/online/tngo_creator_settlement_online/actions/settle_invoice.xml`; `integrations/odoo/online/tngo_creator_settlement_online/models/settlement_fields.xml` (+6 more) |
| `x_tngo_creator_settlement_receipt` | `account.model_account_move` | `Git history (--all)`; `integrations/odoo/online/tngo_creator_settlement_online/actions/settle_invoice.xml`; `integrations/odoo/online/tngo_creator_settlement_online/models/settlement_fields.xml` (+6 more) |
| `x_tngo_creator_test_config` | `base.model_res_company` | `Git history (--all)`; `docs/testing/evidence/CREATOR-BRIDGE-INDEPENDENT-20261008/authority-recovery-probe.mjs`; `docs/testing/evidence/CREATOR-BRIDGE-INDEPENDENT-20261008/bridge-boundary-probe.mjs` (+11 more) |
| `x_tngo_credit_claims` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+15 more) |
| `x_tngo_delivery_confirmation` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+33 more) |
| `x_tngo_enquiry_hash` | reference/history only | `Git history (--all)`; `integrations/odoo-candidate/bridge-service/app-contract.integration.test.js`; `integrations/odoo-candidate/bridge-service/service.test.js` (+12 more) |
| `x_tngo_enquiry_ref` | reference/history only | `Git history (--all)`; `integrations/odoo-candidate/bridge-service/app-contract.integration.test.js`; `integrations/odoo-candidate/bridge-service/service.test.js` (+13 more) |
| `x_tngo_merchandise_test_order` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+43 more) |
| `x_tngo_refund_claims` | `sale.model_sale_order` | `Git history (--all)`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/existing-native-artifacts.json`; `docs/testing/evidence/COMMAND-ISOLATED-APP-CALLERS-20261008/replacement-merchandise-native-contract.json` (+17 more) |

## TNGO modules (uninstall, do not delete their registry rows)

- `tngo_academy_assessment`
- `tngo_booking_operations_copy_20261009`
- `tngo_booking_operations_online`
- `tngo_booking_operations_private_copy`
- `tngo_creator_billing_online`
- `tngo_creator_settlement_online`
- `tngo_merchandise_checkout_online`
- `tngo_merchandise_completion_online`
- `tngo_merchandise_credit_online`
- `tngo_merchandise_delivery`
- `tngo_merchandise_delivery_copy_online`
- `tngo_merchandise_delivery_online`
- `tngo_merchandise_delivery_qa20261009`
- `tngo_merchandise_processing_online`
- `tngo_merchandise_refund_online`

## Server actions, automations and scheduled jobs

| External ID suffix | Model | Display name | Definition |
|---|---|---|---|
| `tngo_merchandise_credit_online.apply_test_credit` | `ir.actions.server` | TNGo apply reviewed test credit | `integrations/odoo/online/tngo_merchandise_credit_online/actions/apply_credit.xml` |
| `tngo_booking_operations_copy_20261009.cancel_test_booking` | `ir.actions.server` | TNGo cancel exact owned test appointment | `integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/cancel_booking.xml` |
| `tngo_booking_operations_online.cancel_test_booking` | `ir.actions.server` | TNGo cancel exact owned test appointment | `integrations/odoo/online/tngo_booking_operations_online/actions/cancel_booking.xml` |
| `tngo_merchandise_processing_online.claim_test_checkout` | `ir.actions.server` | TNGo claim prepared test checkout processing | `integrations/odoo/online/tngo_merchandise_processing_online/actions/claim_checkout.xml` |
| `tngo_merchandise_credit_online.claim_test_credit` | `ir.actions.server` | TNGo claim reviewed test credit | `integrations/odoo/online/tngo_merchandise_credit_online/actions/claim_credit.xml` |
| `tngo_merchandise_refund_online.claim_test_refund` | `ir.actions.server` | TNGo claim reviewed test refund | `integrations/odoo/online/tngo_merchandise_refund_online/actions/claim_refund.xml` |
| `tngo_merchandise_delivery_copy_online.confirm_private_copy_delivery` | `ir.actions.server` | TNGo confirm fixed private-copy delivery | `integrations/odoo/online/tngo_merchandise_delivery_copy_online/actions/confirm_delivery.xml` |
| `tngo_merchandise_delivery_qa20261009.confirm_private_copy_delivery` | `ir.actions.server` | TNGo confirm fixed private-copy delivery | `integrations/odoo/online/tngo_merchandise_delivery_qa20261009/actions/confirm_delivery.xml` |
| `tngo_merchandise_delivery_online.confirm_test_delivery` | `ir.actions.server` | TNGo confirm reviewed test delivery | `integrations/odoo/online/tngo_merchandise_delivery_online/actions/confirm_delivery.xml` |
| `tngo_creator_billing_online.post_test_creator_invoice` | `ir.actions.server` | TNGo post verified test Creator invoice | `integrations/odoo/online/tngo_creator_billing_online/actions/post_invoice.xml` |
| `tngo_merchandise_checkout_online.prepare_test_checkout` | `ir.actions.server` | TNGo prepare reviewed test checkout | `integrations/odoo/online/tngo_merchandise_checkout_online/actions/prepare_checkout.xml` |
| `tngo_merchandise_processing_online.process_test_checkout` | `ir.actions.server` | TNGo process prepared test checkout | `integrations/odoo/online/tngo_merchandise_processing_online/actions/process_checkout.xml` |
| `tngo_merchandise_refund_online.process_test_refund` | `ir.actions.server` | TNGo process reviewed test refund | `integrations/odoo/online/tngo_merchandise_refund_online/actions/process_refund.xml` |
| `tngo_booking_operations_copy_20261009.read_private_booking_event` | `ir.actions.server` | TNGo fixed private copy precise event snapshot | `integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/read_event.xml` |
| `tngo_booking_operations_private_copy.read_private_booking_event` | `ir.actions.server` | TNGo fixed private copy precise event snapshot | `integrations/odoo/online/tngo_booking_operations_private_copy/actions/read_event.xml` |
| `tngo_booking_operations_copy_20261009.read_private_booking_slots` | `ir.actions.server` | TNGo fixed private copy availability | `integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/read_slots.xml` |
| `tngo_booking_operations_private_copy.read_private_booking_slots` | `ir.actions.server` | TNGo fixed private copy availability | `integrations/odoo/online/tngo_booking_operations_private_copy/actions/read_slots.xml` |
| `tngo_merchandise_completion_online.record_test_checkout` | `ir.actions.server` | TNGo record verified test checkout payment | `integrations/odoo/online/tngo_merchandise_completion_online/actions/record_checkout.xml` |
| `tngo_booking_operations_copy_20261009.reserve_test_booking` | `ir.actions.server` | TNGo reserve exact reviewed test appointment | `integrations/odoo/online/tngo_booking_operations_copy_20261009/actions/reserve_booking.xml` |
| `tngo_booking_operations_online.reserve_test_booking` | `ir.actions.server` | TNGo reserve exact reviewed test appointment | `integrations/odoo/online/tngo_booking_operations_online/actions/reserve_booking.xml` |
| `tngo_creator_settlement_online.settle_test_creator_invoice` | `ir.actions.server` | TNGo reconcile verified test Creator invoice | `integrations/odoo/online/tngo_creator_settlement_online/actions/settle_invoice.xml` |
| `tngo_booking_operations_online.cancel_test_booking` | `ir.actions.server` | TNGo cancel exact owned test appointment | `integrations/odoo/online/tngo_booking_operations_private_copy/actions/cancel_booking.xml` |
| `tngo_booking_operations_online.reserve_test_booking` | `ir.actions.server` | TNGo reserve exact reviewed test appointment | `integrations/odoo/online/tngo_booking_operations_private_copy/actions/reserve_booking.xml` |

No `base.automation` or `ir.cron` XML creation record was found in the current integration tree. Check Technical for manually installed historical TNGO automations before removing referenced actions. Historical field identifiers above include removed source.

## Model extensions

- `integrations/odoo/addons/tngo_academy_assessment/models/quiz.py`: extends slide.question, slide.slide.partner, slide.slide; new models none; addon fields tngo_kind, tngo_points, tngo_config, tngo_quiz_receipts, tngo_assessment_epoch, tngo_pass_mark, tngo_max_attempts.
- `integrations/odoo/addons/tngo_merchandise_delivery/models/delivery_guard.py`: extends sale.order, choose.delivery.carrier; new models none; addon fields tngo_merchandise_test_order, tngo_delivery_confirmation.
