# Native booking composition and crash recovery — 2026-10-08

Adds createOdooOnlineBookingExecutor, which connects the existing closed JSON2 transport, pinned reservation/cancellation actions and existing native Appointment reader. Only server-configured kinds are exposed. Descriptors and supported kinds are captured, and native observations remain bound to the original current protected account/instructor mapping. No default activation or credential loader was added.

The journal now accepts an optional recoverClaimed method. Only this fixed-action composition implements it. After lookup finds no receipt, an executing or recovery-pending attempt waits at least 30 seconds; an explicit later advance can acquire a next-version audited recovery attempt using the same immutable claim, request and digest. The action itself must atomically replay that exact native key. The implementation never turns a null lookup into a call to a generic execute method. Legacy executors remain lookup-only.

Recovery appends NATIVE_BOOKING_RECOVERY_PENDING through the existing CAS/audit/outbox transaction. A competing attempt loses that version. A failed or lost native response remains outcome_unknown; a verified stored receipt completes through the existing fresh native observer and audited booking record. An interrupted recovery claim also retains the active-attempt guard. Account/authority are rechecked immediately after awaited lookup, including when its result is null.

## Evidence
221 affected Node tests/subtests passed with zero failures/skips. The set includes actual request/journal/native reader/adapters/transport with isolated migrated SQLite and synthetic native HTTP effects:
- Reserve then cancel, with real native request vs booked vs cancelled projection.
- Native response loss and pre-dispatch HTTP failure: one native effect, same request.
- Worker interruption after initial or recovery claim; lease and exact immutable claim/hash.
- Concurrent recovery: one effect, one recovery audit pair and one final completion pair.
- Legacy no-retry behavior, missing receipt, changed native descriptor, current mapping drift, native event retarget, cross-account reads and account/authority revocation during awaits.
- Ignored recovery audit rolls back before native dispatch; existing audit/concurrency regressions retained.

Focused ESLint and git diff --check passed. Nonincremental TypeScript was run and reports one continuation-branch dependency error: the selectively carried parent Creator route references lib/server/creator-posting-bridge.ts, absent here. There are no booking diagnostics. Parent requested preserving this limitation and will perform canonical type/build verification with its full Creator module present. This lane does not report TypeScript as passed.

Initial composition fixture omitted its required db option and was corrected. The missing native receipt regression originally expected a returned pending DTO, but actual explicit corrupted-receipt rejection is the correct behavior; the regression now asserts that exact rejection and unchanged outcome_unknown row. No source security check was weakened.

## Scope and acceptance
No migration change, production release, native tenant action execution/installation, native offering provisioning, payment or outbound message. The reservation/cancellation actions remain tested XML over explicit ORM doubles; combined HTTP/native effects are synthetic. Actual Enterprise Appointment import/method/notification/concurrency acceptance remains open. The source supports the bounded native policy documented in the module README; full Task 5 scope is not declared complete.
