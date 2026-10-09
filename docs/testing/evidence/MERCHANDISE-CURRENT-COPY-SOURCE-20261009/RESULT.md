# New-copy unpaid merchandise source preparation

Added separate factories pinned to https://tngo-tv-qa-20261009.odoo.com / UUID7b5caf59-f1b2-4360-ad45-d40e02741794. Historical8October factories, action source and journals remain unchanged. New delivery module uses tngo_merchandise_fixture_20261009 XML references; no native product/customer/carrier/action IDs are assumed.

Current private gateway remains unpaid-only and exact-fixture bound; production publication guards and default runtime remain unchanged. The new bridge checks its separate module/source hash. Tests reject the historical UUID before transport, reject redirect to the historical host, and reject a historical action source before mutation. No global/generic origin configuration was introduced.

72focused checks, nonincremental TypeScript and changed-file lint pass. This is source preparation, not installed native configuration or connected acceptance. No native call, payment, stock operation, fixture creation or release occurred. Command waits for Templates and then Commerce to release the serialized API window before fresh merchandise metadata/install/fixture work.
