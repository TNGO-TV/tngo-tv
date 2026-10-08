# Actual Odoo20 Online data-action acceptance — 8 October 2026

Source under test: 7a854b7adf6b7c534ad4038d5fed5cde0b4b617f, after c6c83279639c8c3bde960e89bbab8f50be119359.
Action SHA256: 7ae3eaecd30002638edc7b92a084a3974e47735be9be4e6bd90c7c0371edef2e.

The actual XML/data module was imported through base.import.module.import_module in the official pinned Odoo20.0-20260926 image (Python3.12.3), backed by PostgreSQL16. It used no custom Python addon. Manual fields and the restricted native action were imported successfully; the real native safe_eval accepted and executed the action.

## Results

- 18 native acceptance checks pass: import/field restrictions, apply, exact replay, address/line/rate drift, current carrier/marker, five post-confirm scope rollback cases, receipt-write rollback, native group denial, explicit reselection/history, replay and old-operation rejection.
- Two genuine PostgreSQL transactions used different backend IDs. While the first held its applied action uncommitted, the second received actual native LockError through lock_for_update/SKIP LOCKED. After commit, the competing operation was rejected, the original replay was idempotent, and exactly one delivery line/$55 total remained.
- Seven genuine authenticated JSON2 journeys pass using the existing TypeScript createOdooMerchandiseJson2 and createOdooOnlineDeliveryBridge sources: apply, verified/minimized receipt, exact native replay, real commit followed by a deliberately lost response, read-only reconciliation, native wrong-bearer401, and foreign-customer rejection before mutation. The test-only fetch adapter forwarded the fixed request path/body/headers via docker exec to 127.0.0.1 inside the isolated container; it never contacted the SaaS origin. No production transport URLs were changed.
- The frozen final-scope correction also passes 13 offline action cases (including16 drift subcases),29 action/bridge regressions and nonincremental TypeScript/focused lint.

The first native import fixture used pre20 internal bytes semantics and failed with BinaryValue-required. Correcting only the fixture to RPC-compatible base64 text allowed import. Both failure and success logs are preserved; no production guard was weakened. A shared fixture extraction was rerun against the real runtime and all18 cases still passed.

## Isolation and cleanup

Executor image: docker.io/library/odoo@sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e.
Database: tngo_online20_delivery_acceptance; synthetic records only.
Odoo2GiB/2CPU, PostgreSQL512MiB/0.5CPU; internal-only Docker network, no host ports, source mounts read-only, cron disabled.
Only an isolated one-hour native API key was generated, held inside the temporary data volume and in test-process memory; no key was printed, copied into source or used with the SaaS tenant.
At13:19:44UTC all9 named containers,2 named volumes,8 exclusively owned anonymous volumes and the network were removed and verified absent. The key-containing data volume was removed. executor.json and cleanup.json record exact identities, limits, mounts and absence checks.

## Reproducible sources

- scripts/acceptance/odoo-online-delivery-fixture.py creates the zipped XML candidate and imports it through the native wizard, then supplies real synthetic records/snapshots.
- scripts/acceptance/odoo-online-delivery-native.py runs native action/savepoint cases.
- scripts/acceptance/odoo-online-delivery-concurrency.py runs two actual PostgreSQL transactions.
- scripts/acceptance/odoo-online-delivery-http-fixture.py prepares synthetic records and one-hour local-only authentication.
- scripts/acceptance/odoo-online-delivery-http.py sends one closed /json/2 request to container-local127.0.0.1.
- scripts/acceptance/odoo-online-delivery-json2.mjs composes the unchanged protected TypeScript bridge/transport with that endpoint.

Initialize the disposable DB with official website_sale,delivery,base_import_module and no demo data. Mount integrations/odoo/online at/tngo-source and scripts/acceptance at/tngo-tests read-only. Run the Python acceptance scripts through odoo shell in the exact named disposable DB, company1/site1, using only its synthetic PostgreSQL credential. For HTTP acceptance, start Odoo inside the internal network with DB filter^tngo_online20_delivery_acceptance$, no database list, cron/workers disabled and no published ports; then run:
    TMPDIR=<checkout>/work/tmp node scripts/acceptance/odoo-online-delivery-json2.mjs
The fixed container identity is tngo-online20-20261008-runtime. Preserve evidence and remove only exact labeled resources after checking their ownership and exclusive volume references.

## Remaining current-tenant integration contract

This proves the mechanism in a real isolated Odoo20 runtime, not Odoo Online20.0+e tenant installation entitlement or execution. The tenant has not received this module or action. Actual reviewed import, installed action/model/group IDs, protected VPS key-loader composition and current-tenant acceptance remain distinct. No hosting migration or mandatory Python-addon hosting route is assumed.

Native checkout must still take the same order lock and revalidate accepted delivery evidence; this action does not make an unrelated checkout writer atomic. Current native test-provider/checkout provisioning remains separately unconfigured. No paid, reserved or fulfilled success is implied.

The native image also exposed a concrete invoice compatibility finding: Binary reads use{content,size,filename?}; ir.attachment.datas is removed in favor of raw. ir.attachment.checksum nevertheless remains SHA1/40. Source-contract-excerpts.txt and source-hashes.json preserve the exact image evidence. Invoice transport adaptation is a next implementation item, not included in these shipping acceptance results.
