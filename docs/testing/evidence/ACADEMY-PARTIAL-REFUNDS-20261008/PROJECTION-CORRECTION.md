# Downstream Odoo projection compatibility correction

Independent review reproduced SOURCE_INVALID for the newly verified paired refund fields in the existing exact-key projection validator. The validator now accepts only the complete pair, positive bounded minor units, valid digest and status-consistent cumulative amount; old sources and stored records remain valid.

A partially refunded paid source receives an explicit NATIVE_PARTIALLY_REFUNDED hold. An existing projection retains its original source and records the current refund source in observedSource. It cannot emit a new full-gross draft plan. Cumulative full refund becomes the existing NATIVE_NOT_PAID hold. This records the financial transition without silently rewriting a historical Odoo draft or fabricating a credit-note operation.

Thirty focused tests pass (15 actual Academy and15 projection checks, including the three new compatibility/hold/invalid-proof cases). Independent unchanged reproduction and combined canonical verification are recorded separately.
