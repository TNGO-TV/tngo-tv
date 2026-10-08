# Advertising child-refund order scope correction

Media independently reproduced a foreign-only refund sale_order_ids=[999] being accepted when source_transaction_id still referenced the verified payment for order101. The parent payment search did not include this refund, and the child-refund loop did not check a contradictory explicit order relation.

The reader now accepts only an empty child-refund relation or the exact verified parent order singleton; foreign, mixed and duplicate relations are rejected. Empty is legitimate native inheritance: Odoo declares sale_order_ids copy=False and explicitly uses source_transaction_id.sale_order_ids as fallback. The already verified exact source_transaction_id remains mandatory. No native relation is invented.

Official evidence: https://github.com/odoo/odoo/blob/master/addons/sale/models/payment_transaction.py (sale_order_ids field and _log_message_on_linked_documents).

Validation: 56 focused advertising tests pass, nonincremental TypeScript and focused lint pass. Four regressions cover foreign-only, mixed, duplicate and legitimate empty inherited relations. No schema, live provider/data or fiscal configuration changed.
