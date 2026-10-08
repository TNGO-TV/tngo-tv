# TNGo routing, recovery and remote-control checkpoint — 2026-10-08
Status: read-only investigation plus one existing Sites domain-validation refresh. No DNS edits, deployment, recovery POST, daemon start/pair, firewall change, token expansion or secret copying.

## Production and testing
Production tngo.tv currently routes to Worker tngo-tv (version 78b20f84-b8d8-4b07-bfa4-5137356633c1, source c4ffae02ffa03cc4480dc286f6061ff323d05d10). Worker-managed DNS records for tngo.tv, brands.tngo.tv, creators.tngo.tv and studio.tngo.tv are proxied to tngo-tv. No www.tngo.tv record was visible. DB binding is D1 1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5; BUCKET is R2 tngo-tv. This verifies named TNGo resources, not exclusive use across every account Worker.

The old testing domain tngotv.com has no visible apex A/AAAA/CNAME record and no Worker route. www is a DNS-only CNAME to tngotv.com, TTL Auto. Both zones also show five Clerk CNAME records (accounts, clerk, clk2._domainkey, clk._domainkey, clkmail) and two verification TXT records. No unrelated project data was inspected. The browser DNS list had 8 records for testing and 11 for production. The API DNS read returned 403/code10000; no token scope was expanded.

VPS resolution returned 162.159.143.30 and 172.66.3.26 for the old host; no hosts override exists. Its HTTPS endpoint returns 403/Cloudflare1034 (restricted edge IP). These are also the legacy Sites provider-assigned apex targets. The precise authoritative DNS/cache explanation for the absent visible apex record versus resolver response remains unverified. This is not evidence that the VPS stopped or that the old domain points at production.

The owner-private Site appgprj_6ac6f3364178819182c81e6acd9dc067 (TNGo — isolated testing; version2; custom audience containing only the owner) has no custom domains. Its URL is https://tngo-tv-testing.zenas-capetown.chatgpt.site.
The public legacy Site appgprj_6a8c3d1418188191a3467d4d3b44d2b5 (TNGO TV; version109) still lists tngo.tv/appgdom_6a9204014b7c8191a9c864bfac757942 and tngotv.com/appgdom_6a9219373d148191a16602d29a0f4a49, targeting site---6a8c3d1418188191a3467d4d3b44d2b5. Its stale production association does not override the observed production Worker routing. Do not republish the legacy Site or remove its production association blindly.

At 15:19:53 UTC, the authorized validation refresh of the existing tngotv.com association changed active to pending (provider pending, SSL active, no last error). It returned a replacement public TXT proof:
_cf-custom-hostname.tngotv.com: 24e67c2f-698a-456d-8f0f-1fdf78891a03
The browser's existing value was 83bc76ea-d6d5-4745-87b8-bf0c7f7d213d. OpenAI verification proof stayed unchanged. No DNS was edited.
Proposed next routing action is read-only: resolve the intended Site association and audience for tngotv.com, then reconcile authoritative apex records with that selected provider mapping. The refreshed proof belongs to the PUBLIC legacy Site, not the owner-private isolated testing Site. Updating TXT or apex records against that legacy association is not yet an authorized repair and could expose the wrong testing surface. Preserve both audiences and all current DNS until the exact association and record-level action are resolved.

## Recovery jobs: exact pending proposal
Files:
- /home/ammosync/.local/share/tngo-tv/recovery/media-recovery.mjs
- /home/ammosync/.local/share/tngo-tv/recovery/media-recovery-health.mjs
Each currently hardcodes https://tngotv.com/api/internal/media-recovery. Proposed edit replaces only this URL with https://tngo.tv/api/internal/media-recovery in both files.

Existing units /home/ammosync/.config/systemd/user/tngo-media-recovery.service and tngo-media-recovery-health.service and their .timer files remain unchanged. The first timer uses OnBootSec=2min; health uses 6min; both use OnUnitActiveSec=5min, AccuracySec=15s. Both currently run and fail independently of laptop state.

Existing EnvironmentFile /home/ammosync/.config/tngo-tv/recovery.env exists with0600 permissions and a syntactically valid scoped64hex token. Neither its value nor equality/scope against production has been established or disclosed. An existing-token read-only GET to the old host returned1034. A credential-free GET to production returned401 MEDIA_RECOVERY_UNAUTHORIZED. The token has NOT been sent to production.

Recovery POST is a mutation: bounded existing media jobs can update D1 job/media state, retry/backoff and recovery heartbeat; deployed Academy recovery can fail expired uploads, refresh uploads or quarantine them and recover screenings. It cannot reconstruct original browser bytes that were never retained. Health GET is read-only. Do not describe the recovery job as just a health check.

Execution remains pending coordinator-held approval. After approval and confirmation that the existing token is intended for the production Worker, verify with authenticated GET before enabling the changed target. Preserve original file bytes/hashes before editing; verify only the two URL literals changed and cadence/env remain intact. Observe the normal timer run and health result. Rollback restores both scripts' original bytes/URLs; it does not undo recovery database effects already completed. Testing-domain DNS repair is independent of this production job-target correction.

## Laptop independence and remote control
The VPS boot time was 2026-10-04T21:25:04Z; ssh.service was active since that boot with NRestarts0. One app-server survived from Oct4; another started Oct8 at14:17:51UTC under an SSH session. No confirmed cause for that new session was established. Existing timers already continue without the laptop. An orphaned process is not proof of supervised restart behavior.

Installed codex-cli0.153.4 exposes remote-control start/stop/pair, not status. Start and pair --help were inspected; neither was executed. Existing login status reports ChatGPT authentication, not API-key authentication. No explicit environment_id/exec_server/self_hosted assignment was found in the bounded config inspection. Start/pair help does not establish listener binding, relay transport or daemon persistence, so the no-new-public-listener condition remains unproven. The independent official-docs review confirms only generic secure-relay behavior and the start/pair commands, not headless Linux0.153.4 direct registration or the listener boundary. Do not start even after approval unless installed implementation/effective configuration proves the promised boundary. No further documentation searches are needed. Pairing codes and auth files were not exposed.

Both operational approvals remain pending. No remote-control start/pair, firewall/public listener change, recovery POST or service change has occurred.

## Preserved build checkpoint
Fully verified application b65ec20251c41f20f0aa284cf92635fce6d60a04: 2357 tests passed,1 expected Linux platform skip,0 failed; typecheck/lint/build passed.64 migrations passed. Acceptance remains8/15.
Restore-verified receipt: /home/ammosync/.tngo-odoo/backups/next15-booking-creator-custody-verified-20261008T151807Z/CHECKPOINT-RECEIPT.json
SHA256:605d114c4caace35afb275a484fe65f547cc2296871c78d162d7c2161da1a545
All four repository bundles restored/fsck verified;2224 integrated tracked files match Git blobs exactly. Stable lane WIP overlays are retained as unfinished work. No Next15 deployment is implied.
