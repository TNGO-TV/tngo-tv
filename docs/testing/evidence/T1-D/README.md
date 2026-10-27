# T1-D: Account

Depends on T1-A/B/C. Implementation in progress.

## Blocked
Clerk security, authenticated visual acceptance and deletion require a real isolated Clerk account. No production account will be used or deleted by this thread. Full erasure needs explicit coverage of legacy commerce/instructor records as well as the new D1 Academy schema from thread 3; keep Draft until its inventory and purge acceptance pass.

## Needs from thread 3
Provide the new Academy account data export and erasure hooks, including enrolments, progress, notes, certificates and leads. Never erase another learner's records.

## Design
TNGO TV 07 Shop & Account; TNGO SOCIAL 09 Settings. Preserve existing account components; Clerk owns email, password and two-step sign-in.
