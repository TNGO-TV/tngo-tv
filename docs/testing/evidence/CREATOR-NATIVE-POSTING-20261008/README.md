# Creator native posting checkpoint

Implementation: restricted Online20 data-module action plus closed VPS transport, committed-source posting service and paired-receipt native mappings. See the module README for operation and remaining composition.

Validation:
- 24 actual service/transport tests on migrated local SQLite plus49 Creator PDF and23 existing native invoice tests:96 pass, zero failures.
- 34 actual imported Odoo20 action cases. This is real safe_eval/ORM/customer creation/invoice action_post/PostgreSQL rollback in a disposable database, including a non-superuser administrator and ordinary-user denial.
- Native overlapping transactions: contending lock rejected; fresh retry of a committed but discarded result retained one customer/invoice.
- Before-fix native stale-snapshot probe produced two invoices with a lock-only company anchor. The exact old action is preserved in stale-before-action.xml. After the native anchor revision write, the stale transaction raises SerializationFailure and a fresh retry returns one invoice/customer/exact receipt.
- Eight actual service -> authenticated JSON2 native checks: committed synthetic provider source, initial posting/mapping, exact replay, renewal, lost native response/read-only recovery and invalid-bearer denial.
- npx tsc --noEmit --incremental false; focused eslint; npm run build passed on VPS.

Initial failures are retained and explained: the first JSON2 round trip rejected a valid native receipt because JSONB reordered keys. Canonical object ordering fixed this, with a dedicated regression and successful final native roundtrip. A repeated disposable fixture initially attempted duplicate chart account codes; it now reuses those exact synthetic accounts. An early test expected account reassignment to reach the service, but the existing database identity trigger correctly denied it; the test now asserts that protection and original-account recovery. Initial regex escaping was corrected before successful typecheck.

Provenance: pinned official Odoo20.0-20260926 image sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e. Internal-only Docker network; no host ports. Actual native requests used a short-lived synthetic API key kept only inside a private temporary volume. No SaaS key or real account was read, created or changed. The native test company uses synthetic USD accounting configuration; TNGo's existing SouthAfrica/ZAR company remains unchanged.

Limits: posting alone does not prove native settlement. The actual created invoice is posted/not_paid with residual10000; payment registration/credit notes and the closed Worker-D1/VPS dispatch composition remain implementation work. No live native action installation, enablement, provider activation, payment or deployment is claimed. Source creation and confirmation are two systems; source changes after native posting are retained as source_changed, never claimed as cross-database atomicity.

Raw test/runtime logs are gzip preserved, structured result summaries remain inspectable JSON. executor.json identifies exact synthetic resources; cleanup.json verifies their removal, including temporary credentials. The unchanged before-probe is intentionally a defect reproduction; run the after-probe to assert the correction.
