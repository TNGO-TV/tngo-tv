# Native booking reservation and closed JSON2 checkpoint — 2026-10-08

Continues the existing native booking journal, request composition, reader and reviewed Instructor structure. No new schema migration. Adds an Online-importable, private data action for one exact configured native assignment, real source/receipt verification, and a closed server-side JSON2 transport. Cancellation and reservation executors declare only their own supported kind.

## Behavior
- Server-owned action/model/group identities and exact source hashes; current mapping and native scope reread before/after effects.
- Reservation locks website/type/assignment/customer, checks the native interval, current exact assignment and competing capacity, creates one test appointment with an immutable request receipt, and verifies resulting scope/recipients/duration/line before commit.
- Existing operation receipts support read-only reconciliation after a lost response. Native request status stays request until Odoo actually confirms it.
- Transport sends only selected read fields and configured action.run calls to the fixed TNGo origin. It validates before retrieving the protected key; rejects arbitrary models, writes, actions, host overrides and redirects; bounds responses and strips native error details.
- Single native assignment, unpaid offerings without native questionnaires/max-booking policy are currently implemented. Multi-assignment selection, payment-step and native-form policies remain further Task 5 work, not silently approximated.
- Current atomic lock evidence is simulation only. Participating action serialization does not establish safety against every unrelated Enterprise writer.
- No default activation, native offering creation, SaaS action install/execution, live order or outbound message.

## Verification
- 189 focused Node tests/subtests pass, zero skips/failures (exact commands/results in verification.json).
- 10 reservation and 10 existing cancellation Python cases pass against actual XML action bytes with explicit isolated ORM doubles; many field-drift subcases are included.
- Exact retained official Odoo20 opcode/name validator passes with three negative controls.
- Nonincremental TypeScript, focused ESLint and git diff --check pass.
- New transport tests use synthetic HTTP; these are not authenticated SaaS or Enterprise Appointment executions.
- Independent integration probe shows durable operation status confirmed while actual native appointment status is request and legacy public projection lacks bookingStatus. Parent owns the correction and has acknowledged the finding. Probe uses isolated fixture DB and native double only.

## Remaining acceptance
The actual installed target is Odoo Online20.0+e. Protected Enterprise Appointment source/runtime was unavailable and tenant read audit found no public offerings. Actual Enterprise reservation/cancellation execution, native notification suppression and nonparticipating-writer concurrency remain unverified. The already-saved real Community20 merchandise executor evidence is separate and is not reused as Appointment acceptance.

Claim committed before a native dispatch remains a further recovery increment: the journal currently performs lookup-only after a claim. The fixed action can support exact-key idempotent redispatch, but this checkpoint does not silently enable it.

## Corrections during verification
The new Python recordset double initially inherited list inequality instead of recordset identity comparison; its equality behavior was corrected. TypeScript narrowing in the closed read-ID validator was corrected. No authority checks were relaxed.
