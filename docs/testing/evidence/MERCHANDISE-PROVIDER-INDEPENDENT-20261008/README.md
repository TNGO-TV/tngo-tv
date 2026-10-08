# Independent merchandise provider correction review

Initial target: Templates' uncommitted provider correction after shipping 899c337. Corrected target: 197450b. The exact same synthetic actual-service fixture reproduction was rerun without changing its scenarios.

- Additional native transaction order relation [200,999]: before returned payment_pending with checkout URL; after NATIVE_CHECKOUT_UNVERIFIED and no URL.
- Native transaction retargeted to [999] during the independent Stripe PaymentIntent proof: before returned payment_pending with URL; after NATIVE_CHECKOUT_UNVERIFIED and no URL.
- Server-owned customer mapping changed during proof: both inspected revisions reject NATIVE_CUSTOMER_CHANGED and return no URL.

All scenarios attempted native synthetic creation exactly once. This review changed no Templates source and used no real provider records or payments. The two concrete defects are independently resolved at 197450b. Reproduction depends on the candidate's actual fixture and runs from that checkout; absolute paths identify the reviewed VPS lanes.

Command:
TMPDIR=/srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/.sites-runtime/tmp node /srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008/.sites-runtime/merchandise-provider-independent-review.mjs
