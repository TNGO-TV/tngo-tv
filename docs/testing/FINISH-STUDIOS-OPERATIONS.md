# Studios recovery and monitoring runbook

Configuration: ops/studios-operations.json. Offline readiness check: `node scripts/check-studios-operations.mjs`; exit2 currently means eight missing operator inputs, not an application-test failure. This file is a reviewed configuration inventory, not an installer. It contains no credential values and sends nothing.

## Existing service and local change

Read-only systemctl inspection on 14 September 2026 found both tngo-media-recovery.timer and tngo-media-recovery-health.timer loaded, enabled, active/waiting, with last trigger 19:10:02 SAST. It does not prove every job succeeded. Tracked timer cadence remains five minutes; initial recovery delay2min, health6min, accuracy15s. No timer changes were applied.

Tracked service definitions live in ops/systemd. Runtime scripts are installed under the operator's ~/.local/share/tngo-tv/recovery; credentials belong in the existing private ~/.config/tngo-tv/recovery.env (UMask0077), not Git. Central must separately install the validated health script when integrating this change; changing this checkout does not update that installed copy. Do not replace or display the credential file.

Health GET /api/internal/media-recovery is bearer-authenticated, follows no redirects and times out after30seconds. `scripts/media-recovery-health.mjs` emits aggregate counts only: heartbeat, processing, stalled, failed, uncertainSubmissions, attention, healthy. Exit0 means recent heartbeat and no stalled/failed/uncertain/attention; exit1 means unavailable/invalid response or credential; exit2 means intervention needed. Processing alone is not a failure. The server's existing stalled threshold is retained. Alert delivery is disabled until an actual destination and operator are assigned.

## Operator response

1. Open **/studio/processing** as verified owner; choose **Refresh**. Record aggregate counts, time and error code, not credentials or private playback URLs.
2. For stale/never-run heartbeat, inspect the two existing timer/service states and recent aggregate service outcomes. Do not rotate a token simply because a request failed. Confirm endpoint availability and installed-script revision with Central.
3. For normal processing, allow the existing bounded recovery pass. **Check waiting videos** requests the existing recovery action;409 means another pass owns the lease. Refresh after it finishes; do not run competing jobs.
4. For stalled jobs, inspect exact upload/job ID privately and the existing technical failure findings. Uncertain provider submission requires owner reconciliation, not a new reservation or duplicate provider submission. Rights/identity/privacy mismatches require a corrected independently reviewed version; never force ready/public.
5. After recovery, verify the same job becomes ready or has a clear owner action and the next health check returns0. Audit and original objects must remain. Escalate repeated failures to the assigned operator through the approved channel only; none is configured by this package.

## Verified backup baseline and restore readiness

Use Central's tngo-fresh-backup-release-20260914/HANDOFF.md receipt: v81 source49b8452,85tables/1,913rows,42R2objects/5,007,112,923bytes,18settings. Its verified coverage is41playable Stream entries covered by39originals plus2playback transcodes; three pending reservations have no bytes. Preserve its archive, hashes, key and recovery evidence. Exporter was disabled/revoked and returned404. This task neither re-enabled it nor captured another multi-GB archive.

Before any off-host transfer, supply destination/access, key custodian, retention, RPO/RTO and restore executor. Keep key custody separate from the encrypted archive. No default destination or retention period is inferred. Off-host transfer and alert delivery stay disabled in the inventory until approved inputs and actual implementation/acceptance are complete.

For a future authorized restore drill: select the existing verified archive; verify receipt/hash; decrypt only in isolated private disk staging under the custodian; restore into disposable D1/R2 bindings; compare schema/tables/rows/cells and object size/hash manifest; verify the41playback coverage mapping and distinguish pending reservations; run application checks with isolated bindings; record timing against approved RPO/RTO; remove only disposable drill resources after evidence is retained. No production restore or automatic deletion is part of this runbook. Avoid the known shared-memory /tmp capacity/EIO path; use disk staging. A second capture is justified only by changed source/data or an approved backup schedule.
