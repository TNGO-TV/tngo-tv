# TNGo Online test Creator invoice posting

This is an Odoo20 data-only importable module: manual protected fields and a restricted server action. It has no Python model extension. Installing it alone does not configure or enable posting. Company1 x_tngo_creator_test_config must contain an exact protected descriptor (schemaVersion, revision, enabled, mode=test, companyId=1, websiteId=1, currencyId, productId, journalId, incomeAccountId, receivableAccountId, taxIds=[]). Configuring a live tenant is outside this source checkpoint; no descriptor values or credentials are provisioned here.

post_test_creator_invoice runs only for the administrator group on company1 and an exact scoped request. It checks the current service product, existing income/receivable accounts, sales journal, USD currency and currently supported empty-tax policy. It never removes native product taxes or changes company fiscal configuration. It creates a customer only by exact marked account identity; it never adopts an email match. The existing approved price is one USD100 monthly invoice line.

The action owns customer creation, invoice creation, action_post and the durable exact request/result receipt in one native transaction. The locked company anchor is also written through a guarded revision so older repeatable-read snapshots fail serialization instead of missing a newly committed invoice. Concurrent requests fail the native lock and retry in fresh transactions. Exact native retries return the original receipt. Failed posting, changed scope or failed receipt writes roll back all action changes.

Posting is not settlement. The action never registers payment, creates credit notes, emails invoices, changes a subscription or releases funds. A posted invoice remains unpaid until actual native reconciliation. It uses the existing source's exact approved period and provider invoice identity.

Application code:
- lib/server/creator-native-posting.ts prepares a durable paired audit/outbox request from committed Creator provider evidence, protects current authority at the atomic boundary, recovers lost acknowledgements, records confirmation and derives exact-account native mappings.
- lib/server/creator-native-posting-transport.ts performs only the configured action and bounded scoped native receipt reads through JSON2. The API key callback belongs on the VPS. No key is read from Worker environment or committed.
- The Worker/VPS closed prepare/read/confirm composition is the next increment; the service's combined-process acceptance fixture is not claimed as deployed application composition.

Validation under docs/testing/evidence/CREATOR-NATIVE-POSTING-20261008:
34 actual imported Odoo20 safe_eval/native posting/scope/rollback cases; actual PostgreSQL contention; before/after stale-snapshot duplicate reproduction; eight authenticated actual JSON2 service checks;96 service and existing invoice regressions; type/lint/build. Odoo20 image and synthetic runtime metadata are preserved. No live tenant/provider credentials or data were used. Temporary credentials/database/containers were destroyed after acceptance.
