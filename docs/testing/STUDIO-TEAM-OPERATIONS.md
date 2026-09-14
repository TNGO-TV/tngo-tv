# Team-readiness operations and cache review

## Reviewed health update for Central

Source on v83 already fixes stalled-job classification. Installed copy still has the older predicate that can call stalled jobs healthy.

| File | SHA256 |
| --- | --- |
| Installed `~/.local/share/tngo-tv/recovery/media-recovery-health.mjs` | `b6187dd1f6bda05553a5cdc5aeefb903ff5558dbaae48b4088dd2503ad902146` |
| Validated repository `scripts/media-recovery-health.mjs` | `88c26db4762bfdd741170b1f419da8effa1dd3351975d5aa358e3a591e2c6838` |

Prepared `scripts/stage-studio-health-update.mjs`. Default/`--check` is read-only and has passed against the installed file. Central's `--apply` checks both approved hashes, refuses unexpected installed bytes or a symlink, preserves a hash-named600-mode backup, stages in the destination directory and renames the candidate. It never reads credentials, changes timers or enables alerts. Replay of the current revision is a no-op. Temporary-directory installation tests cover preservation/replay and refusal of an unreviewed revision. **Only --check was run against the installed service copy.**

Central installation sequence after reviewing this commit:

```sh
node scripts/stage-studio-health-update.mjs --check
node scripts/stage-studio-health-update.mjs --apply
node scripts/stage-studio-health-update.mjs --check
```

Run as the existing TNGO service operator, whose home contains the installed scripts. Coordinate a single installer; if the hash changed, stop and reconcile rather than overwrite. No service restart is needed for the next oneshot timer execution to load the new file. Central should observe the next health-service result, verify the new installed hash and attach that installation receipt. The validated candidate hash is fixed intentionally; future source changes need a fresh review.

No task messaging tool is available here. This concrete install request is delivered through the committed handoff, not represented as already installed or acknowledged by Central.

## Actual hosted observations

14 September2026 19:04:52UTC: authorized **read-only GET** health check with the existing dedicated TNGO recovery token returned recent heartbeat, processing0, stalled0, failed0, uncertainSubmissions0, attention0, healthy=true. The credential was read only by the local process and never printed. No recovery POST was issued.

Both timers were enabled/active/waiting; last trigger21:03:42SAST. Both oneshot services had Result=success and ExecMainStatus=0. These are point-in-time observations, not a guarantee that future jobs or alert delivery work.

For stale heartbeat or exit1: confirm endpoint and timer/service state, do not reset credentials automatically. For exit2/stalled/failed/uncertain/attention: owner opens `/studio/processing`, Refresh, inspects the exact job privately and follows FINISH-STUDIOS-OPERATIONS.md. Uncertain creation is reconciled, never blindly resubmitted. Existing recovery leases and approval checks remain. Alert delivery, off-host destination, custody, retention, RPO/RTO and restore executor remain explicit operational inputs; no policy or infrastructure was invented.

## Studio-only cache audit

Read `lib/server/clerk-customer.ts`, both Channel Studio layouts, Studio layout, the private API headers and the internal recovery route. With hosted Clerk enabled, the authentication wrapper sets private,no-store for Studio/Channel Studio pages and `/api/studio/**`, `/api/brand-studio/**` responses, including signed-out denials. Layouts are force-dynamic. Internal health GET separately uses no-store and a dedicated machine token.

Hosted signed-out checks at19:04:58UTC: `/studio` and `/channel-studio` returned307; session, homepage, enquiries, partners, processing and channel-detail APIs returned401; media-review returned403 because its same-origin gate runs first. All nine responses had cache-control private,no-store with no Age or CF cache-hit header. No private response bodies or cookies were saved.

This establishes denial-response cache headers, not authenticated cross-user cache isolation or browser back/forward behavior. Central retains overall Worker/CDN/cache review and the authorized two-session cache check. No shared Worker or authentication/cache helper change is proposed by this task; no duplicated viewer/Academy cache audit was run.
