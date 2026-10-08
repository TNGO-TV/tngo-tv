# Creator posting bridge checkpoint

The closed prepare/read/confirm service retains source and paired receipts in D1; the explicit VPS dispatcher retains the existing protected Odoo key, pinned native action descriptor and retry journal. No Worker key binding, generic RPC, listener or service activation was introduced.

Validation:66 focused tests pass, including actual service/client/VPS composition, current-scope mutations, source changes during dispatch, both lost acknowledgement boundaries, atomic receipt rollback, bounded authority, protected Linux files and durable disk-journal recovery. Typecheck with incremental disabled and focused lint pass. The CLI bundle builds. Final VPS production build completed successfully at frozen source f5fd1223ebe29fa20c31b9e6b0f92ebc4d92f4b5; production-build.log.gz preserves its output.

Nine actual authenticated JSON2 journeys against the pinned disposable Odoo20 runtime pass: exact action XMLID/code/group/model and company/site configuration, current committed source to native posting, paired D1 confirmation/mapping, replay, renewal, native acknowledgement loss, Worker acknowledgement loss and invalid bearer denial. This used actual Odoo20 ORM/transactions. The Worker HTTP layer in this harness wraps the actual service in a synthetic Response; the root integration independently owns the real HTTP entrypoint checks.

The disposable executor initially omitted the official image's database environment variables, allowing its entrypoint default to override the synthetic database password. init-entrypoint-before.log.gz preserves the failure. The corrected executor sets only synthetic container database values and verifies readiness; the final native acceptance passed. No live key was read. cleanup.json records the exact removed test containers, volumes, internal network and synthetic key volume.

Native posted invoices retain not_paid/full residual. Payment registration and native credit-note implementation continue separately. No live native module installation, credentials, provider activation, real account/invoice or deployment is claimed.
