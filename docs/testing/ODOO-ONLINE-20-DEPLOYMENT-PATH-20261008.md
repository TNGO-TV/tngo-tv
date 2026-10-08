# Odoo Online 20 integration path — 8 October 2026

## Current decision

Continue the approved TNGo application and its existing VPS integration against the current tenant, https://tngo-tv.odoo.com. The tenant is Odoo Online 20.0+e. Do not treat the isolated Python shipping addon as an installable component of that tenant. No hosting migration is assumed or required by this report.

This corrects the shipping lane's earlier "installed guarded addon only" composition assumption. The addon and its genuine Odoo 19/PostgreSQL tests are preserved as component evidence. They do not establish SaaS 20 compatibility, an installed endpoint, or a usable current deployment path. The same Online restriction was already recorded in /srv/ammosync/workspaces/tngo-odoo-integration/docs/ODOO-LIVE-VERIFICATION.md; the implementation must follow that existing record.

## Evidence from the actual tenant

The Templates lane repeated a protected read-only version and authenticated /doc-bearer/<model>.json audit on 8 October. It reports 20.0+e / series 20.0 and ten successful model documentation reads. No business method or server action was executed.

The current documented native interfaces include sale.order.create(vals_list), choose.delivery.carrier.update_price()/button_confirm(), payment.transaction.action_refund(amount_to_refund=None), account.move.action_post()/action_reverse(), account.move.reversal.reverse_moves(is_modify=False), stock.picking.button_validate(), ir.actions.server.run() and base.import.module.import_module(). No inspected model exposes tngo_confirm_delivery or another installed TNGo custom method.

Method presence establishes a native contract to inspect and implement against. It does not prove permission to perform a write, an existing approved TNGo server action, or the combined atomic and idempotent guarantees required by the current shipping implementation. The lane is preserving the raw non-secret metadata, hashes, field inventory and exact unresolved contract separately.

## Supported development route

Keep the approved TNGo interface and protected integration code outside Odoo on the existing application/VPS infrastructure. Use the actual tenant's scoped native JSON-2 reads and documented methods. Reuse the protected key and existing bridge ownership; credentials remain on the VPS. Do not substitute a new generic RPC endpoint, browser session cookie or copied Worker secret.

Odoo's version-20 documentation says Online does not support custom modules of the Python-addon kind. Its Studio documentation describes sandboxed Execute Code server actions. The official importable-module tutorial describes XML/data modules and JavaScript, with sandboxed logic and no arbitrary Python implementation files. These are distinct mechanisms, not evidence that the shipping addon can be uploaded to Online. [Odoo 20 hosting documentation](https://www.odoo.com/documentation/20.0/administration/odoo_sh/getting_started/create.html), [Odoo 20 Studio actions](https://www.odoo.com/documentation/20.0/applications/studio/automated_actions.html), [official importable-module tutorial, master branch](https://www.odoo.com/documentation/master/developer/tutorials/importable_modules.html).

The data-module tutorial is not a version-20 execution result. Current model metadata confirms that native server-action and module-import interfaces exist, but import permission and a suitable installed guarded transaction remain unproven. Do not create or execute live actions to manufacture compatibility evidence.

For shipping, preserve the quote, current ownership, exact address/rate, prior receipt, replay and concurrent-checkout requirements. A sequence of independent remote reads and writes cannot be claimed equivalent to the existing single guarded native transaction. The next implementation must identify an existing native transaction satisfying those requirements, or specify and test an Online-compatible server action/data contract. A native portal/checkout flow may be evaluated as the transaction owner, but cannot silently replace the approved TNGo customer experience.

## Precise unresolved contract and choices

The missing contract is one authorized native operation that rechecks current order/company/site/account/address/carrier/payment state, applies or reselects delivery atomically with concurrent checkout, records an exact durable idempotency receipt, and returns or reconciles the actual native result after a lost acknowledgement. The tenant currently documents the constituent native actions; it does not expose the existing custom tngo_confirm_delivery method.

Continue native read adapters, protected bridge composition, customer journeys, accounting, recovery and tests while resolving that contract. There is no current evidence that a hosting change is unavoidable. If supported Online-native mechanisms cannot satisfy it, the exact alternatives to present are:
- Retain Online and implement a proven permitted native/server-action transaction while preserving the approved TNGo interface.
- Retain Online and explicitly assess a native checkout transaction owner against the same customer experience and ownership requirements.
- Separately assess a compatible Odoo 20 development host for the custom Python addon, with licensing/version/hosting implications established before any migration or purchase.

No plan, host, access, credential, live financial action or production deployment was changed. No new permission request is needed for the ongoing independent build. At this correction, original technical acceptance was 5/15. The later integrated booking review accepts Task11 and raises it to6/15; see evidence/BOOKING-COMBINED-20261008/README.md. Academy homepage/category redesign remains on hold.

## Latest independent integration check

Root revision af920a8 passed type-check, lint, production build and all tests: 1,853 total, 1,843 passed, 10 skipped, zero failures. The newly integrated legacy R2 recovery correction now rejects a missing claimed original instead of issuing a false success. This application verification is separate from current-tenant native execution proof.

Latest restore-verified full source backup remains the 11:44 receipt:
`/home/ammosync/.tngo-odoo/backups/next15-invoice-advertising-reselection-20261008T114440Z/CHECKPOINT-RECEIPT.json`
SHA-256: `419e7af992ff65e5e408c3b263a391ef1b807df64a76923b28488dfbeaec94fe`.
The real Odoo 19 acceptance supplement remains preserved alongside it; its limitations above apply.

Fresh native method/field/action metadata is now integrated in [the actual-tenant capability receipt](evidence/NEXT15-MERCHANDISE-20261008/online20-capability/CHECKPOINT.md). A bounded search for visible TNGo-named server actions on the two delivery models returned zero matches; differently named/inaccessible actions were not ruled out.
