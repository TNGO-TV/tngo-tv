# CP6-C-SO1 handoff — Studios & Operations

Completed one documentation-only readiness package in the assigned `tngo-studios-operations` worktree, branch `codex/tngo-studios-operations`, baseline `da223023e01f1b6a71fbc1bd8b1fd820846e28d9`. The commit containing this handoff is the checkpoint commit; obtain its SHA with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO1.md`.

Changed files: this handoff, `CP6-C-SO1-STUDIOS-OPERATIONS.md`, `route-coverage-CP6-C-SO1.csv`, `route-boundaries-CP6-C-SO1.csv`, `evidence/CP6-C-SO1-reconciliation.json`, `evidence/CP6-C-SO1-recovery.json`, and one appended status entry in `CHECKPOINTS.md`.

Coverage: 14 owned pages, 63 application APIs and one disabled Worker backup API; 22 boundary-confirmation routes separately recorded. Each owned row has provenance and a next acceptance check. 62 source files have exact test references, which do not automatically establish handler execution. Historical 42-page/112-API register preserved. No new code defect or hosted pass claimed.

Recovery: newer Central Command receipt closes actual capture/extraction/isolated restore and captured-object integrity subitems (85 tables, 1,913 rows, 42 R2 objects, all 41 ready Stream entries covered). Two Stream-only copies are transcodes. Off-host/retention/key custody, operator/loss/outage limits, integrated migration reconciliation, private-media hosted acceptance and alert receipt remain open. Existing timers and private media preserved; no capture or messages.

Validation: checked source/evidence references, CSV/JSON structure, route completeness/uniqueness and counts, unchanged application and manifest/lockfile, and whitespace. Reused CP5's 46-file passing evidence for unchanged app/lib/drizzle/package scope. No application tests rerun or dependencies installed for documentation. Later Worker changes remain part of Central Command's full candidate validation.

Local versus live: fresh read-only Site check reports active version 77 at https://tngotv.com. No deployment, provider activation, broadcast, billing, production write or new hosted acceptance. Shared API/schema changes: none. Central Command merges compatible documentation and its checkpoint row; publication remains centralized. Other owners' checkouts were not edited.

Next task: CP6-C-SO2, isolated actual-handler reconciliation coverage for `/api/studio/media-processing/[jobId]/reconcile`, including denied roles/origin, stale/replaced attempts, replay/provider failures and no-publication behavior. Follow the detailed scope in `CP6-C-SO1-STUDIOS-OPERATIONS.md`; save one checkpoint and stop. Central Command separately confirms the listed mixed API boundaries and prepares the integrated candidate. Do not block local work on unrelated roster/content/provider decisions.
