# Dedicated TNGO recovery services

These are **user service** definitions for the current Linux VPS. They have been validated with `systemd-analyze --user verify`. Node at `/usr/bin/node` is v22.22.1. The `ammosync` Unix user's existing linger setting is enabled; this is a shared host account, not a newly isolated OS account. All runtime files, unit names and credentials below are dedicated to TNGO. No other project's service or storage is used.

## Proposed installation

- Copy `scripts/media-recovery.mjs` and `scripts/media-recovery-health.mjs` into `%h/.local/share/tngo-tv/recovery/`.
- Install these four unit definitions into `%h/.config/systemd/user/`.
- Create `%h/.config/tngo-tv/` with mode 0700 and `recovery.env` with mode 0600. It holds only TNGO's recovery credential. Never print its contents or put the value into command arguments, task text or source.
- Set the identical dedicated credential as the secret `TNGO_MEDIA_RECOVERY_TOKEN` in the existing TNGO Site's hosted settings. Apply the environment revision by redeploying the already approved saved version; preserve every other key.
- After activation approval, reload the user service manager, run one recovery pass, inspect its allowlisted output and the authenticated health result, then enable both timers. Verify no application job was published or allocated by the recovery pass.

Each recovery invocation checks at most five existing processing jobs. The recovery and health timers run every five minutes, with initial boot delays of two and six minutes respectively. Both use `NoNewPrivileges`, a restricted socket-family list, a private umask and disabled core dumps. These user units do not establish isolation from other processes running under the same Unix user.

The health checker emits only heartbeat and aggregate counts. It reports failures using its process exit code and the journal; no emails, messages or Datadog alerts are sent. A monitor outside this VPS is still needed to detect loss of the whole host. No alert delivery is claimed operational.

## Current activation status

Not installed or enabled. Automatic approval review rejected creating/transferring the persistent credential because publication authorization did not explicitly approve storage in both protected VPS settings and hosted Site settings. The attempted credential command did not execute. No credential was created, no Site environment key was changed, and no timer was enabled.

Required owner decision: authorize creation and transfer of this dedicated credential to the two named settings locations and activation of these two TNGO timers. Do not provide a secret value in chat.

## Verification and rollback

After approved activation, verify the recovery service completes successfully, the health service reports `recent`, both next-run times exist and a stopped recovery timer produces a stale heartbeat after 15 minutes. Existing integration tests simulate missed events and failures; an empty live pass proves wiring only.

To disable, stop and disable only `tngo-media-recovery.timer` and `tngo-media-recovery-health.timer`. Remove or rotate only the dedicated TNGO recovery secret if needed, using the normal hosted environment deployment workflow. Preserve database recovery history and leave ordinary webhooks/manual Studio checks available.
