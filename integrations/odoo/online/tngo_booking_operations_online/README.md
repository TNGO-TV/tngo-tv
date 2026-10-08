# TNGo Online test booking operations

This is an importable XML/data module for Odoo 20 with the native Enterprise Appointment app. It contains no custom Python addon, public endpoint, role grant or credential loader. It is source only: it has not been installed or executed in the live Online tenant.

The cancellation action cancels an exact owned **test** appointment through the installed metadata's `calendar.event.action_set_appointment_cancelled()` method. This is distinct from `action_cancel_meeting(partner_ids)`, whose documented behavior can remove an attendee without cancelling the complete appointment. The reservation action described below is additive and remains subject to actual Enterprise acceptance.

The protected adapter uses a server-installed descriptor, pins the external XML identity, native model, administrator group, unbound/private action and exact action code hash. It never accepts an action ID, native event mapping or model from a public request. Existing native booking observations supply the exact current account/customer/instructor/assignment/period source; private fields stay off the customer response.

The native action:
- Requires TNGo company 1, website 1, an exact event/type/booker/assignment mapping and the explicit `x_tngo_booking_test` marker.
- Locks the event, type, booker, assignment, website and existing booking lines inside the action transaction. Lock contention fails and is reconciled; it is not claimed to serialize unrelated native writers which do not participate in the same locking protocol.
- Cancels only a complete event with exactly one assignment line and the exact reserved capacity. A matching line alone cannot authorize cancellation of a group or multi-assignment event.
- Applies the type's current minimum cancellation window to an active booking, binds the original source revision and rejects attended/no-show states. An already cancelled owned event may receive its exact receipt without invoking cancellation again.
- Revalidates all scoped fields after the native method and after receipt persistence. Any scope change or receipt failure aborts the transaction.
- Stores the complete private request, original request digest and exact result. Same-operation replay verifies the current cancelled event; a different operation or reactivated event cannot silently reuse the receipt.
- Produces cancellation evidence only. It neither issues a refund nor claims payment settlement, released capacity, email suppression, or external calendar behavior beyond what subsequent actual Enterprise acceptance proves.

The TypeScript adapter independently verifies the stored receipt after execution and on read-only reconciliation. JSONB key ordering is supported without weakening structural equality. A lost response remains ambiguous until the exact receipt and current cancelled observation agree. Only the explicit combined fixed-action executor implements the journal's recoverClaimed contract. A generic or legacy executor remains lookup-only.

## Verification and remaining acceptance

The actual XML text is tested with isolated ORM contract doubles, including simulated transaction rollback, current policy rejection, post-method identity changes and receipt corruption. The saved official Odoo 20 opcode/name validator accepts it. These are source/contract tests, not native Enterprise ORM execution.

The existing actual Community 20 import/locking/JSON2 evidence for the merchandise data-action pattern remains separate. Community does not contain Enterprise Appointment, and no populated live native availability or authorized Enterprise executor was available in the recorded audit. Actual module import, Appointment method effects (including notifications and external calendar hooks), current slot/capacity behavior and concurrent native transaction acceptance still require that supported executor. No fake Appointment model is substituted for this acceptance.

A supported Online import route requires the tenant's existing import/Studio capabilities and administrator configuration; whether this module is acceptable to the current SaaS tenant must be verified there. No hosting migration, purchase, new access or live action creation is assumed or performed.

## Exact reservation action and closed transport

The source now includes reserve_test_booking on appointment.type. It locks the stable TNGo website, exact type, assignment and customer before a bounded exact-operation lookup. The same private operation key cannot create a second event through participating action calls. Existing receipt replay retains the original native request/booked result even if the native appointment was subsequently confirmed.

The first supported native policy is one explicit user or resource assigned to the mapped type, no native payment step, no questions and no nonzero max_bookings policy. This is necessary because the installed calendar_get_available_slots contract exposes a union of intervals without assignment identities; the source does not invent a per-assignment contract or bypass unknown form/payment rules. Other policies return a visible native-form/policy error. This does not reduce the intended Instructor feature scope: those policies require their real native contracts and acceptance as subsequent work.

Within that policy, the action checks the current native UTC available interval, configured duration, lead time and scheduling horizon. It separately checks overlapping appointment booking lines and, for a staff user, busy attendee calendar events. Resource capacity uses the peak concurrent reserved quantity with end boundaries before starts; it does not sum disjoint bookings. A 1001-row sentinel rejects incomplete capacity evidence. Nonshareable resources reject overlap.

The created native event preserves Odoo's own resulting request/booked status. Its exact type/booker/assignment/capacity/period/recipient/calendar-owner/duration/test marker and current offering scope are revalidated after creation and after receipt storage. Failure aborts the event/line/receipt transaction. No native price, fee, payment or immediate confirmation is fabricated.

The server adapter pins the reserve action's code hash, external identity, model, administrator group and lack of public bindings. It verifies the native receipt and current existing Appointment reader independently after mutation and during recovery. The separate closed JSON2 transport permits only the fixed Appointment reads, exact receipt-key search and configured reserve/cancel actions. Generic create/write/unlink, direct cancellation methods, arbitrary searches/models/hosts/actions, redirects and implicit retries are rejected before credential retrieval. Responses are bounded, field-allowlisted and sanitized.

Native source/contract tests explicitly use an isolated ORM double. Its simulated lock contention/capacity retry is not actual PostgreSQL or Enterprise concurrency proof. No native Enterprise Appointment source/runtime, populated live slot or live action was obtained or activated by this increment. The actual pinned Community20 merchandise evidence remains separate. The combined executor now connects the protected transport, both action adapters and existing native reader. The journal can recover an interrupted execution claim through its explicit exact-key recovery method, using the same immutable request/claim and an audited version claim. Executing or recovery-pending attempts have a 30-second active-attempt guard. Legacy executors remain lookup-only. Combined tests use isolated SQLite and synthetic HTTP/native effects; they are not authenticated Enterprise execution acceptance.
