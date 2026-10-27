# Closing the Odoo account — owner runbook

TNGO no longer uses Odoo. All Odoo code, routes, settings and secrets have been deleted from the platform (owner order, 27 October 2026); TNGO D1 and Stripe (test mode) are the system of record. Nothing in the TNGO codebase calls Odoo, and nothing should be added back.

These steps are for the owner (or Dot) to clean up and then close or downgrade the Odoo account itself. They are carried out in Odoo, not in the TNGO code. Production and any Odoo test copy are separate databases; repeat the steps for each one you keep.

## Before removing anything

1. Take an Odoo backup/export of the database and keep the receipt. Export and keep invoices, payments, orders, contacts and any accounting records the business must retain by law. Removing TNGO customizations is not deleting business records.
2. Export the custom field values and server actions listed below, so there is a record of what was installed.

## Remove TNGO customizations in Odoo

Enable developer mode in **Settings → General Settings → Developer Tools → Activate developer mode**. Menu wording can vary by Odoo version; identify records by the model/external ID below, not by numeric IDs.

1. **Settings → Technical → Automation → Automated Actions** and **Scheduled Actions**: filter by the TNGO module/external IDs below and by code containing `x_tngo_` or `x_mux_`. Export, then deactivate them. Do not touch unrelated Odoo jobs.
2. **Settings → Technical → Actions → Server Actions**: find each action below by External ID (developer menu → View Metadata). Export its code, unbind it, then deactivate it. Prefer module uninstall for module-owned records.
3. **Apps**: remove the default Apps filter, search each technical module name below, open its menu → **Uninstall**. Review the uninstall preview, including dependent modules and record counts. Stop if it would remove business/accounting data you must keep, and ask Odoo support. Uninstall dependent TNGO modules first.
4. **Settings → Technical → User Interface → Views**: remove TNGO custom/inherited view fragments that still reference the fields below, after exporting them. Check saved filters too.
5. **Settings → Technical → Database Structure → Fields**: search **Field Name** for each identifier below. After module uninstall, delete only orphaned manual TNGO fields. Never remove native fields with similar names.
6. **Settings → Technical → Database Structure → Models**: remove only genuinely custom TNGO models, after their records, access rules, menus and views are gone. Never delete native models such as `slide.channel`, `slide.slide`, `sale.order`, `account.move`, `res.company`, `calendar.event` or `crm.lead`.
7. Re-open the affected Odoo screens and the Technical lists to confirm nothing TNGO remains. If anything fails, restore the backup rather than forcing a SQL fix.

## Downgrade after cleanup

The owner signs into the Odoo customer account that owns the subscription, opens **My account → Subscriptions**, selects the database's subscription and requests the **Custom → Standard** downgrade for the next permitted billing date. If no downgrade control appears, open an Odoo support/account-manager request with the subscription/database identity and request removal of Studio/custom-code/API entitlements after the customizations above are gone. Ask Odoo to confirm the effective date and revised recurring amount in writing. Removing TNGO's code does not itself change a paid contract. If leaving Odoo entirely, export and reconcile retained business records, then request non-renewal/cancellation rather than deleting the database first.

Reference: [Odoo apps/module uninstall documentation](https://www.odoo.com/documentation/20.0/applications/general/apps_modules.html). Confirm account-specific downgrade controls with Odoo support.

## Custom fields

`base.model_res_company` identifies `res.company`; `account.model_account_move` identifies `account.move`; `sale.model_sale_order` identifies `sale.order`; `calendar.model_calendar_event` identifies `calendar.event`. "Reference/history only" means confirm in Technical → Fields before acting.

| Field | Defining model reference |
|---|---|
| `x_mux_asset_id` | reference/history only |
| `x_mux_playback_id` | reference/history only |
| `x_tngo_booking` | reference/history only |
| `x_tngo_booking_` | reference/history only |
| `x_tngo_booking_cancellation` | `calendar.model_calendar_event` |
| `x_tngo_booking_request_key` | `calendar.model_calendar_event` |
| `x_tngo_booking_reservation` | `calendar.model_calendar_event` |
| `x_tngo_booking_test` | `calendar.model_calendar_event` |
| `x_tngo_checkout_preparation` | `sale.model_sale_order` |
| `x_tngo_checkout_processing` | `sale.model_sale_order` |
| `x_tngo_checkout_recording` | `sale.model_sale_order` |
| `x_tngo_creator_account` | `base.model_res_partner` |
| `x_tngo_creator_invoice_id` | `account.model_account_move` |
| `x_tngo_creator_lock_revision` | `base.model_res_company` |
| `x_tngo_creator_posting_receipt` | `account.model_account_move` |
| `x_tngo_creator_settlement_config` | `base.model_res_company` |
| `x_tngo_creator_settlement_receipt` | `account.model_account_move` |
| `x_tngo_creator_test_config` | `base.model_res_company` |
| `x_tngo_credit_claims` | `sale.model_sale_order` |
| `x_tngo_delivery_confirmation` | `sale.model_sale_order` |
| `x_tngo_enquiry_hash` | reference/history only |
| `x_tngo_enquiry_ref` | reference/history only |
| `x_tngo_merchandise_test_order` | `sale.model_sale_order` |
| `x_tngo_refund_claims` | `sale.model_sale_order` |

## TNGO modules (uninstall; do not delete their registry rows)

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

## Server actions

| External ID suffix | Model | Display name |
|---|---|---|
| `tngo_merchandise_credit_online.apply_test_credit` | `ir.actions.server` | TNGo apply reviewed test credit |
| `tngo_booking_operations_copy_20261009.cancel_test_booking` | `ir.actions.server` | TNGo cancel exact owned test appointment |
| `tngo_booking_operations_online.cancel_test_booking` | `ir.actions.server` | TNGo cancel exact owned test appointment |
| `tngo_merchandise_processing_online.claim_test_checkout` | `ir.actions.server` | TNGo claim prepared test checkout processing |
| `tngo_merchandise_credit_online.claim_test_credit` | `ir.actions.server` | TNGo claim reviewed test credit |
| `tngo_merchandise_refund_online.claim_test_refund` | `ir.actions.server` | TNGo claim reviewed test refund |
| `tngo_merchandise_delivery_copy_online.confirm_private_copy_delivery` | `ir.actions.server` | TNGo confirm fixed private-copy delivery |
| `tngo_merchandise_delivery_qa20261009.confirm_private_copy_delivery` | `ir.actions.server` | TNGo confirm fixed private-copy delivery |
| `tngo_merchandise_delivery_online.confirm_test_delivery` | `ir.actions.server` | TNGo confirm reviewed test delivery |
| `tngo_creator_billing_online.post_test_creator_invoice` | `ir.actions.server` | TNGo post verified test Creator invoice |
| `tngo_merchandise_checkout_online.prepare_test_checkout` | `ir.actions.server` | TNGo prepare reviewed test checkout |
| `tngo_merchandise_processing_online.process_test_checkout` | `ir.actions.server` | TNGo process prepared test checkout |
| `tngo_merchandise_refund_online.process_test_refund` | `ir.actions.server` | TNGo process reviewed test refund |
| `tngo_booking_operations_copy_20261009.read_private_booking_event` | `ir.actions.server` | TNGo fixed private copy precise event snapshot |
| `tngo_booking_operations_private_copy.read_private_booking_event` | `ir.actions.server` | TNGo fixed private copy precise event snapshot |
| `tngo_booking_operations_copy_20261009.read_private_booking_slots` | `ir.actions.server` | TNGo fixed private copy availability |
| `tngo_booking_operations_private_copy.read_private_booking_slots` | `ir.actions.server` | TNGo fixed private copy availability |
| `tngo_merchandise_completion_online.record_test_checkout` | `ir.actions.server` | TNGo record verified test checkout payment |
| `tngo_booking_operations_copy_20261009.reserve_test_booking` | `ir.actions.server` | TNGo reserve exact reviewed test appointment |
| `tngo_booking_operations_online.reserve_test_booking` | `ir.actions.server` | TNGo reserve exact reviewed test appointment |
| `tngo_creator_settlement_online.settle_test_creator_invoice` | `ir.actions.server` | TNGo reconcile verified test Creator invoice |

## Model extensions (removed by uninstalling the module)

- `tngo_academy_assessment`: extends slide.question, slide.slide.partner, slide.slide; new models none; addon fields tngo_kind, tngo_points, tngo_config, tngo_quiz_receipts, tngo_assessment_epoch, tngo_pass_mark, tngo_max_attempts.
- `tngo_merchandise_delivery`: extends sale.order, choose.delivery.carrier; new models none; addon fields tngo_merchandise_test_order, tngo_delivery_confirmation.
