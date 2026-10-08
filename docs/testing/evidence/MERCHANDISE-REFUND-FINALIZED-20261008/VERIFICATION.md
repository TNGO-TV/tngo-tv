# Completed refund history verification

Source `f6d74ed3d58cb3ca1a40613c98b2c2ed4c50dfe4`. Actual SQLite lifecycle/history/accounting integration: 25 passed, zero failures. Includes sequential partial/partial/full refunds, earlier replay after later order versions, late failed observation preserving approved success, completed observation lease recovery reads, prior lease/failure holds, recorded dispute, stale versions, paired-receipt corruption, source drift, ownership revocation, atomic rollback and lost commit acknowledgement. Final nonincremental TypeScript and exact changed-file lint passed.

Installed Miniflare/workerd local D1: 7 acceptance checks passed. Production lifecycle, history and atomic writer run against actual local D1; native/provider observations and effects remain synthetic. No live provider/native or deployed acceptance is claimed.

Initial test harness failures were corrected (duplicate dependency loading, append-only audit corruption attempted by fixture, invalid lease UUID length, missing statement proxy metadata). The corrupt-read tests now preserve database append-only controls and inject only the read boundary. All diagnostic logs are retained. An overbroad `npm run lint` scanned generated browser bundles, exited 1 and caused temporary memory contention; it is not reported as passing. Canonical verification explicitly excludes those generated directories.

No full canonical run has yet been performed at this source. Command's preceding d015a16b run passed but predates this module. The next combined verification is coordinated with Command to avoid overlapping heavy runs.

VPS backup: `/home/ammosync/.tngo-odoo/backups/commerce-refund-finalized-20261008T222926Z`; bundle verified, restored and all 2885 tracked files byte-compared against the archive. Generated Python cache preserved separately. Receipt SHA-256: `9137b2abc533c7a5315b713660b9eec2923a1912111ac29b187192896ef7c22d`. This evidence follows the backed-up source.

No deployment, production data changes, credentials or native/provider network execution.
