# Explicit advertising publication review

The existing owner form now requires a reviewed release before activating or scheduling a revision. Editing its copy, artwork, destination, disclosure or schedule clears that confirmation. Reactivation opens the same review form; pause/archive remain direct. The API requires a literal true decision and records the exact normalized content hash, resulting version and rights/disclosure confirmation in its transactional audit. Confirmation never grants owner access or publishes a draft.

69 actual-handler/database and existing placement/Odoo tests pass. Six actual React/browser journeys at390/1440 pass: exact review and reset, persisted audit, pause/reactivation and transient failure retry. Both screenshots inspected. Identity ingress and transport use isolated fixtures. Existing live placements/data are not changed.

This is the review-control increment of original Task13. Native advertising payment/accounting and immutable historical creative snapshot enforcement remain open; the full advertising task is not claimed complete.
