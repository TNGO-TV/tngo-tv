# Corrected advertising review verification

Both independently reproduced findings are corrected in the root working tree identified by exact source hashes in verification.json.

- AD-1: original POST/PATCH revocation cases pass after changing only the fixture membership row used. Nine additional POST/PATCH/DELETE cases covering revocation, demotion and removal return403 and preserve partner rows, audits and outbox exactly. Total11/11 pass.
- AD-2: actual Chromium390/1440 verifies all17 mutable form controls disabled during a held successful PATCH reply. A user headline edit is blocked; artwork and confirmation are disabled. After completion, editing is enabled and newly selected artwork remains with fresh review required.

The before-fix evidence is preserved unchanged. All execution used isolated SQLite and synthetic identity ingress with external browser traffic blocked. No live account/provider changes, no root source edits. This verifies the correction and does not claim campaign billing, historical creative snapshots or overall Task13 completion.
