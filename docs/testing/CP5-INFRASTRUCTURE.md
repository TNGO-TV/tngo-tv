# CP5 — infrastructure and recovery

Baseline: clean `c204f1450079b66cf7e389ae82689077cca71fe9`, inspected 13 September 2026. CP5 performs read-only live checks and an offline restore rehearsal. It does not release a candidate or certify production disaster recovery.

## Inventory and evidence

| Area | Evidence and result | Limit |
| --- | --- | --- |
| Existing Site | Sites `get_site`: active, latest version 74, `https://tngotv.com`. Manifest preserves original project, `DB`, `BUCKET`. | No deployment or environment change. |
| Domain/TLS | Sites domain listing: tngotv.com active, provider/SSL active; successful curl certificate verification. | Historical tngo.tv registration remains pending/pending_validation; no domain recovery attempted. |
| D1 | Live overview returned `DB` and 50 table names; local rehearsal applies all 35 SQL migration files and compares 83 tables / 410 schema objects. | Overview omits later alphabetic tables despite omitted_tables=0. It cannot establish complete live migration state. No guessed table reads or production export. |
| R2 originals | Reconciled September 11 provider evidence: 41/41 catalogued objects present, exact sizes, 5,007,083,732 bytes; 38 recorded hashes. This supersedes earlier September 11 notes saying HEAD checks were unavailable. | Historical HEAD checks, not fresh CP5 object reads, full rehashes, retention proof or unreferenced bucket coverage. Three hashes remain missing. |
| Stream and upload | Existing local recovery/upload/state/Academy integration checks pass; actual September 11 private reservation inspection is retained as historical evidence. | Current provider processing, interrupted real upload/resume and private review/playback require hosted acceptance. CP3 remains authoritative; no fresh reservation or provider write. |
| Scheduler | Dedicated TNGO user timers both active/waiting; both last services success/exit 0. Recent journal samples show recent heartbeat, healthy=true, zero checked/processing/stalled/failed/uncertain/attention. | Empty passes prove wiring, not recovery of a real missed webhook. No units, timers or secrets modified. |
| Monitoring | Health checker detects stale/never-run/failure/review and malformed/unreachable responses in fixtures. Existing journal carries only aggregate output. | External alert delivery is unconfigured; host-loss detection and designated operator receipt unproven. |

Historical object source: `docs/evidence/20260911/backend-recovery/provider-checks.json`; context: the “Latest backend recovery checkpoint” section of `docs/private-media-checkpoint-20260911.md`. Recovery behavior and installed service boundaries: `docs/media-recovery-runbook.md` and `ops/systemd/README.md`. These are separate evidence dates, not a claim that all providers were freshly inspected today.

The initial sandbox could not access the user service bus or resolve the public hostname. Reviewed read-only host execution succeeded; these sandbox restrictions are not live incidents. No credentials were read. Only the four named TNGO units and their two journals were inspected.

## Isolated restore rehearsal

Run `python3 scripts/acceptance/cp5-restore.py` from the repository root (the script also resolves its root when called elsewhere). Python 3 standard library only. It creates a fresh temporary SQLite database, applies every SQL migration with foreign keys enabled, and seeds five synthetic organization/channel/media/audit rows plus a 44,032-byte synthetic object. It never contacts D1, R2, Stream or Drive.

SQLite backup plus object copy is followed by deliberate source metadata damage and object deletion. Recovery goes to another database/file. Assertions compare every table's rows and all schema definitions, run integrity/foreign-key checks, verify private draft/no-auto-publish defaults, reject audit update/delete, compare the restored SHA-256, and detect subsequent object corruption. Temporary fixtures are removed on exit. Evidence: `evidence/CP5-restore.json`.

This proves a small SQLite/filesystem fixture can be recovered with its guards intact. It does **not** rehearse managed D1 recovery, production export import compatibility, cross-service consistency, provider asset recovery, backup retention, encryption/access to backups, or production RPO/RTO. The synthetic object is not brand media and is never published.

## Bounded observations

Four local SQLite reader threads ran 25 exact-ID lookups each against the restored fixture: 100 queries, no errors. Timing is saved with the fixture evidence; this is a database micro-observation, not an application concurrency/capacity test.

Eight sequential curl GETs were made from this Linux VPS with 20-second request limits and no concurrency. Region and network class were not established. Six requests to confirmed routes succeeded with certificate verification:

| Route | First / second time to first byte |
| --- | --- |
| Homepage | 4.594 / 0.768 seconds |
| Academy | 0.762 / 0.717 seconds |
| Hardy Rifles official-media API | 3.759 / 0.386 seconds |

The initial two API probes used `hardy`, returned 404, and are retained separately as a sampling error; the repository-confirmed slug is `hardy-rifles`. Do not treat those probes as a product defect or omit them from the raw sample record. Evidence: `evidence/CP5-http.json`.

The slow first homepage/API samples need investigation; cold-start/cache effects are hypotheses only. Two samples per route cannot establish percentiles, error rates, load capacity or cause. No browser rendering/Core Web Vitals, video startup/seek/rebuffer, upload-processing latency, SA/international connection comparison or physical-device acceptance was measured.

## Recovery operator procedure

Accountable role: TNGO Site owner; incident executor and backup custodian must be named before testing sign-off. Current access and notification delivery to those people are not proven.

1. Triage using the owner processing health view, dedicated TNGO service status and aggregate journal. Record UTC incident time, last completed heartbeat, queue age and affected attempt; do not copy tokens or signed URLs. An empty healthy pass is not media acceptance.
2. For missed callbacks/provider errors, follow `docs/media-recovery-runbook.md`: inspect the existing attempt, preserve private/review guards, allow bounded recovery/backoff, and escalate attention stops to owner review. Resume incomplete bytes from the original device. Do not allocate a replacement or publish to clear a warning.
3. For suspected data loss, preserve evidence and coordinate any production write pause through applicable operational authorization. Establish the intended recovery point, available database backup, object manifest/hashes, provider references and matching validated source. Inventory access and retention before declaring a backup usable.
4. Rehearse that actual backup in an isolated authorized destination first. Compare schema/migration state, row counts and key relationships, private/release flags, append-only audit behavior, object presence/size/full hashes, signed playback and entitlement checks. Keep restored jobs/callbacks/schedulers from dispatching against production providers. No production destination was used in CP5.
5. Have the owner review expected data loss, measured duration and reconciliation for newer events. Use the existing Site's supported release/recovery workflow with applicable authorization. A source rollback does not roll back D1, R2 or provider state. Prefer a validated forward fix when schema compatibility is uncertain; never blindly replay migrations or reset history.
6. After authorized recovery, verify the completed heartbeat, private playback and access boundaries, reconcile duplicate/late events, confirm operator receipt of the alert, and record actual recovery point/duration. Production recovery and alert delivery remain gates until this is done.

## Gates carried to CP6

| ID | Required evidence / dependency | Current status |
| --- | --- | --- |
| CP5-01 | Authorized production backup inventory, retention/access, full live migration state and actual backup restore in isolation; owner-approved RPO/RTO and named operator/custodian. | Open. Synthetic rehearsal passed; managed recovery not exercised. |
| CP5-02 | Fresh authorized object presence/full checksum coverage and retention; real private transfer/resume, processing/recovery/playback acceptance. | Open. Historical 41 HEAD checks reconciled; three hashes absent. Preserve CP3 gates and exact attempt boundaries. |
| CP5-03 | Approved external monitoring destination, designated operator, controlled alert receipt and host-loss rehearsal. | Open. Local detection/current scheduler wiring pass; external delivery unconfigured. No messages sent. |
| CP5-04 | Investigate slow first responses; browser/video/upload observations on SA and international connections plus isolated application concurrency under agreed limits. | Open. Small HTTP/local-DB samples only; no live load test. |

Carry CP1-01–04, CP2 release verification, CP3-01–05 and CP4-01–04 unchanged. CP5 is locally checked with operational acceptance gates open, not overall testing go/no-go.
