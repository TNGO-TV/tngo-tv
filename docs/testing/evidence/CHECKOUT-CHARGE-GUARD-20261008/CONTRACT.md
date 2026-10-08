# Native completion Charge verification

The private native recording action now independently reads the succeeded PaymentIntent's exact Charge before payment.data is queued. It requires the reviewed test customer, PaymentIntent, currency and amount, paid/captured success, no dispute and zero refund. Missing or mismatched proof fails closed.

34 focused Node tests, eight Python XML fixture tests and scoped ESLint pass. The installed pinned Odoo20 action rejects synthetic disputes and refunds without an event or receipt, then passes queue rollback, exact-event replay, scoped native processing and card-brand replay. Provider requests are mocked and networking disabled. No production activation, real Stripe, browser acceptance or Task12 closure is claimed. Prior accounting/physical evidence remains separately scoped.

The TypeScript change in this commit is only the protected source hash. Integration owns its dispute-verifier fix; local compatibility commit 9378ece5 is separate and need not be picked.
