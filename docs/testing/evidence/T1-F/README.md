# T1-F: Access and account acceptance tests

Depends on T1-A through E. Validation in progress.

## Blocked
Full deletion acceptance is blocked by the legacy/Academy purge inventory in T1-D. Isolated Clerk and SES acceptance are unavailable without their runtime bindings. No production credentials or account data are used.

## Validation
Focused real SQLite tests cover invitation single-use/expiry/revocation, role tampering, gate on/off, waitlist throttling, bulk import/SES limits, feedback persistence/upload limits, account privacy/deletion isolation, and anonymous analytics. Full cloud verification and visual evidence are being collected.
