# Native booking payment schema audit — 8 October 2026

Read-only fields_get through the existing protected VPS Odoo client; no booking, invoice, payment or configuration values were read, and no business/provider records were changed. The protected key remained in its existing store and memory only.

Current installed native relations:
- calendar.event.sale_order_line_ids -> sale.order.line.
- sale.order.line.calendar_event_id -> calendar.event, calendar_booking_ids -> calendar.booking, order_id -> sale.order.
- calendar.booking.calendar_event_id, appointment_type_id, partner_id, product_id, account_move_id and order_line_id identify the payment-stage booking and its native invoice/order line.
- sale.order.transaction_ids/invoice_ids -> payment.transaction/account.move.
- payment.transaction.sale_order_ids/invoice_ids/source_transaction_id and account.move.reversed_entry_id/reversal_move_ids support scoped payment/refund checks.

Neither a booked calendar state nor has_payment_step is a receipt. Accounting must bind the preserved verified account/instructor booking observation to these exact native links, then verify native invoice/payment and independent test-provider proof. Missing links stay unverified; Instructor monthly fee stays zero and measured-data tariff stays null.

Reserved 0061 implementation is separate; these files are metadata evidence only. No atomic booking reservation or native write method is inferred from a field relation.
