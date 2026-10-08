# Media outbound dispatch checkpoint — 8 October 2026

Continues frozen2942b97e2cabd9b828b5c09a5fa95f144eed68cc on the existing Media branch/workspace. The owner-authorized resume readback found that commit, preserved cache state and completed dispatcher5/5 receipt unchanged. No duplicate worktree, reset, install or security bypass occurred.

## Implemented

The one-pass dispatcher reads only the protected pending endpoint on https://tngo.tv, bounds and validates the response, verifies current session authority before and after trusted native ingress opens, and composes the existing exact-custody runtime/provider sink. It installs no service or listener; native ingress lifecycle remains an explicit trusted runtime adapter. It performs no automatic retry after ambiguous transport results.

A new lost-ready-reply regression reproduced that originals were retained and the sink stayed closed, but the already-enabled provider transport was not disabled. The dispatcher now requests a current-owner stop bound to its exact capture and latest start claim after failure or source EOF. Stop preserves source_eof/interrupted originals and returns verified stop evidence. Completed stop replay performs no new provider call, and a newer start claim blocks stale cleanup. Current owner loss cannot be bypassed: native transport closes; machine provider cleanup remains explicitly unconfirmed until a current owner can act.

No migration changed. New source: scripts/lib/broadcast-capture-dispatcher.mjs. Shared delta after2942b97: internal capture route, capture-control service and client, native acceptance harness and fixture injections. Exact hashes are in evidence/BROADCAST-DISPATCH-20261008/TESTED-SOURCE.json.

## Verification

158 affected broadcast checks pass, including eight dispatcher checks, actual protected/owner routes, migrated SQLite, retained Python spool, EOF stop, lost response, malformed pending input, authority loss and stale cleanup. Typecheck, focused lint and production build pass. This is not a new complete combined verifier pass: prior full-lane migration-continuity failures and Command-owned0065 registration/rehearsal remain as recorded in the capture-control handoff.

Native dispatcher normal:21,117 retained bytes/3segments,64video141audio decoded; receiver63video139audio is partial. Revocation retained/recovered14,023 bytes; actual owner Stop retained/recovered13,816 bytes. Existing pinned image sha256:7c0d170205553a4f6fa92c992bbd5e7ebeb64dbf7e06d48983675053bdd490ee, network=none,no host ports,read-only source. R2/provider control operations are simulated; TLS/auth/native reader/spool/protected routes/native sink execute. No real remote durability, real provider dispatch or geographic results are claimed.

Browser acceptance remains blocked by Chromium's “No usable sandbox!” with sandbox enabled; prior failed evidence is preserved. No unsandboxed fallback or host security change. Existing regional evidence was updated only to distinguish new local native coverage from still-unmeasured North America/early Asia targets; prices/customer tariffs and original criteria remain unchanged.

## State and continuation

Canonical acceptance remains8/15:2,3,4,6,7,9,11,13. Implemented/tested source is separate from integration/deployment; Task14/15 remain open. Continue technical integration and supported browser/regional evidence as the established environment permits; checkpoints are not stop or approval gates. The existing tsconfig.tsbuildinfo dirty cache and original untracked Python cache remain preserved. All live deployment,DNS/domain,access/security,remote-control action2,Academy redesign,Tervory,credentials/billing,backup purge/alternate destination and further Shot Bonus holds remain. Recovery timers unchanged; tngo.tv -> tngo-tv and org_tngo/company1/website1 remain pinned.
