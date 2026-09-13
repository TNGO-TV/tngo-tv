# CP6-B — recovery checks and remaining evidence

13 September 2026. **Recovery checks are running; actual backup recovery and alert delivery remain unverified.** The owner confirmed they should receive problem notifications. This selects the recipient only; it does not select a delivery channel, authorize messages or appoint a backup custodian.

## Completed checks

- Fresh Sites read confirms original active Site/version 74 at `https://tngotv.com`; original DB/BUCKET preserved.
- Both dedicated TNGO recovery timers are active/waiting. Latest observed trigger: 18:17:42 SAST. Both services succeeded with exit 0. Recent aggregate journals show a recent heartbeat, healthy=true, no failed/stalled/uncertain/attention jobs and zero jobs checked. These are empty healthy passes, not an actual failed-upload recovery test.
- Both installed recovery scripts match the checked-in scripts byte-for-byte by SHA-256. No service invoked, stopped, restarted or modified; no credential read.
- Live database overview again returns only 50 tables through `editorial_decisions`, despite reporting zero omissions. A bounded read of the exact returned `academy_courses` table confirms the `paywall_enabled` column exists. Only schema names were retained, not production rows. This resolves that narrow column uncertainty; it does not certify all live migrations or supply a database backup.
- Scoped discovery of repository material and the dedicated TNGO recovery directory did not establish a usable actual production backup. Available Sites tools expose an overview and bounded rows, not backup export/restore or R2 object reads. No provider backup absence is asserted. Local development databases and Drizzle schema snapshots are not production backups.

Evidence: [CP6-B recovery record](evidence/CP6-B-recovery.json). No source change; CP5's unchanged 46-file passing regression and synthetic restore are reused rather than rerun. No real backup restore or fresh object checksum claim is made.

## What remains, in plain language

| Gate | What is still needed | Current evidence |
| --- | --- | --- |
| CP5-01: recover database | Identify the actual backup/recovery point, who can access it and how long it is retained; restore it in a separate approved location and verify the result | Synthetic CP5 restore only; full live migration history unknown |
| CP5-01: recovery responsibility | Name who will perform recovery and look after backups; agree how much recent work could be lost and how long an outage may last | Owner confirmed as notification recipient, not as recovery executor/custodian; limits not agreed |
| CP5-02: recover media | Fresh object presence/size/full-hash checks and retention evidence, plus real private upload/resume/processing/playback | September 11: 41 catalogued objects present, 38 hashes recorded; historical, not fresh checks |
| CP5-03: notify owner | Select an external delivery channel, configure it through an approved service, send an explicitly authorized test and confirm receipt; separately verify detection if this VPS disappears | Owner is recipient; channel and outside-host monitoring still unconfigured |
| CP5-04: performance | Representative browser/video/network observations and slow-response investigation | Remains for CP6-E; no new performance test in CP6-B |

The three historical hash gaps are mapped in `docs/private-media-checkpoint-20260911.md`: `pof-usa-revolution-di.mp4` (12,281,130 bytes), `pof-usa-renegade.mp4` (14,447,744 bytes), and `pof-usa-revolution.mp4` (10,754,363 bytes). These are missing recorded hashes, not proof of missing/corrupt media. Do not mark database hashes verified without reading the actual bytes and checking provenance.

## Concrete backup rehearsal receipt

Complete this record when actual backup access is available. Keep backup contents and credentials out of Git and task messages.

1. Record source Site/binding, backup identifier/time, retention, authorized custodian, access method and matching source revision. Identify object manifest/provider references belonging to the same recovery point.
2. Select a separate approved recovery destination. Disable outbound jobs, callbacks and provider dispatch in that destination before loading data. Do not overwrite live DB/BUCKET or reuse unrelated project storage.
3. Restore the actual backup, recording start/end times and errors. Compare schema/migration ledger, table counts/relationships, integrity, private/release flags, append-only audit protection and entitlements. Compare restored media byte lengths and full hashes against an independently established manifest.
4. Verify private playback/access boundaries using approved data and isolated service configuration. Reconcile events newer than the backup; a database snapshot alone is not synchronized R2/Stream/Stripe recovery.
5. Record the age of recovered data and elapsed recovery time; compare with the owner's agreed limits. Have the named operator sign off and remove rehearsal data under its approved handling policy. Mark every unavailable check blocked.

No backup was supplied or restored in CP6-B. Creating another synthetic fixture would not close this gap.

## Prepared alert rehearsal — not sent

Recipient: **TNGO owner, confirmed in this task.** Delivery channel/address: pending. The following message is prepared for explicit test-send authorization after selecting the channel:

> TNGO TEST ALERT — This is a planned notification test. No outage has been declared. Please confirm you received this message. Reference: CP6-B.

For an actual incident, include only incident type, UTC time, last successful heartbeat, aggregate queue counts and the instruction to inspect `/studio/processing`. Exclude credentials, private asset URLs and customer data.

The current checker logs health locally and exits nonzero for unhealthy/unavailable responses; it has no delivery adapter. A separate monitor must detect missing heartbeats if the VPS is down. Configure that through the chosen approved monitoring service; merely sending a test message does not prove host-loss detection. Keep unchanged healthy checks quiet, notify on meaningful failure/recovery, and avoid duplicate alerts during the same incident.

Rehearsal sequence after applicable setup/message authorization: verify normal monitoring, deliver the labelled test and obtain receipt, simulate stale/unreachable input in the monitor's isolated test facility, confirm failure and recovery notifications, and record timestamps/operator acknowledgement. A real timer stop or host-loss exercise needs a separately scoped operational plan; CP6-B did neither. Never stop production just to make this document look complete.

## Decision

**NO-GO remains unchanged.** The notification recipient is now resolved, but CP5-01/02/03 remain open and CP5-04 carries forward. CP6-A account-holder checks and all other gates remain open. No deployment, provider allocation, infrastructure changes, production writes or external messages occurred.
