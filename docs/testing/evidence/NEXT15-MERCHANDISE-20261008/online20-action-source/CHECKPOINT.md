# Online20 delivery action source checkpoint

This checkpoint adds a concrete XML/data-module action source contract for the existing Online target, while preserving the separately named Python addon and its Odoo19 evidence. It does not install, invoke or activate an Online action. Task12 remains open.

Files: integrations/odoo/online/tngo_merchandise_delivery_online/{__init__.py,__manifest__.py,models/order_fields.xml,actions/confirm_delivery.xml,README.md}; tests/odoo_online_delivery_action_test.py; tests/merchandise-online-action.test.mjs; scripts/acceptance/check-odoo20-action-source.py.

The action uses a fixed company/site/test-order/account/wizard context, current native full snapshots, internal ORM order-first locks, native rerating and confirmation, and an atomic complete-request receipt with explicit prior-receipt re-selection. It has no imports, raw SQL, sudo, public endpoint, automatic rule, role grant or payment/fulfillment action. Native rejection escapes so the surrounding native request transaction rolls back; the future protected bridge must preserve ambiguous error outcomes rather than infer a successful apply.

Evidence:
- 12 synthetic XML action cases passed, including ignored/malformed scope, current content change, native lock contention, pending payment, exact replay, changed carrier, rate/post-confirm rollback, receipt-write rollback, corruption and history.
- 36 Node tests passed: existing merchandise shipping regressions plus the new action wrapper.
- Existing 14 Python-addon harness tests passed unchanged.
- Focused ESLint and git diff --check passed.
- Exact official Odoo20 opcode/name validator passed; three import/attribute-assignment/dunder negative controls were rejected.
- Upstream source pinned at 7ad4a6f250dff81dda0cfd37c2d77ec4b29bc2e3, seven source-file contents verified against their recorded SHA256 values.
- Fresh read-only tenant primitive metadata confirms manual JSON fields. Public RPC documentation excludes the internal lock helper, consistent with its api.private annotation in official source. That absence is not interpreted as absence of internal ORM locking.

The source fixture uses a native-shaped record harness and emulates transaction rollback/locks. The bytecode check uses Python3.14.4 and selected exact upstream validator definitions; it is not full safe_eval policy, current Online execution, import acceptance or a real PostgreSQL concurrency test. An intermediate restricted-fixture run failed because CPython datetime required the native preloaded-module import shim; the harness was corrected to match upstream, without changing action permission policy. The initial ten cases and final twelve cases pass.

Remaining concrete work: protected canonical snapshot/request-hash adapter and exact reviewed installed-action identity; x_ field aliasing; strict lookup-only ambiguous-outcome reconciliation; isolated Odoo20 import/full safe_eval/native lock and authenticated JSON2 acceptance; checkout using the same order lock/current delivery evidence. The current request handler still has no native merchandise transport installed. The separate uncommitted JSON2 transport candidate remains excluded from this checkpoint and cannot claim Online readiness.

No production changes, native business writes, live key movement, new credentials, hosting change or plan purchase occurred.
