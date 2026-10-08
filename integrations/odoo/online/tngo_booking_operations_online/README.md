# TNGo Online test booking operations

This is an importable XML/data module for Odoo 20 with the native Enterprise Appointment app. It contains no custom Python addon, public endpoint, role grant or credential loader. It is source only: it has not been installed or executed in the live Online tenant.

The current action cancels an exact owned **test** appointment through the installed metadata's `calendar.event.action_set_appointment_cancelled()` method. This is distinct from `action_cancel_meeting(partner_ids)`, whose documented behavior can remove an attendee without cancelling the complete appointment. Reservation is the next action; this module does not yet reserve appointments.

The protected adapter uses a server-installed descriptor, pins the external XML identity, native model, administrator group, unbound/private action and exact action code hash. It never accepts an action ID, native event mapping or model from a public request. Existing native booking observations supply the exact current account/customer/instructor/assignment/period source; private fields stay off the customer response.

The native action:
- Requires TNGo company 1, website 1, an exact event/type/booker/assignment mapping and the explicit `x_tngo_booking_test` marker.
- Locks the event, type, booker, assignment, website and existing booking lines inside the action transaction. Lock contention fails and is reconciled; it is not claimed to serialize unrelated native writers which do not participate in the same locking protocol.
- Cancels only a complete event with exactly one assignment line and the exact reserved capacity. A matching line alone cannot authorize cancellation of a group or multi-assignment event.
- Applies the type's current minimum cancellation window to an active booking, binds the original source revision and rejects attended/no-show states. An already cancelled owned event may receive its exact receipt without invoking cancellation again.
- Revalidates all scoped fields after the native method and after receipt persistence. Any scope change or receipt failure aborts the transaction.
- Stores the complete private request, original request digest and exact result. Same-operation replay verifies the current cancelled event; a different operation or reactivated event cannot silently reuse the receipt.
- Produces cancellation evidence only. It neither issues a refund nor claims payment settlement, released capacity, email suppression, or external calendar behavior beyond what subsequent actual Enterprise acceptance proves.

The TypeScript adapter independently verifies the stored receipt after execution and on read-only reconciliation. JSONB key ordering is supported without weakening structural equality. A lost response remains ambiguous until the exact receipt and current cancelled observation agree. This source does not activate the journal's unresolved-claim redispatch automatically.

## Verification and remaining acceptance

The actual XML text is tested with isolated ORM contract doubles, including simulated transaction rollback, current policy rejection, post-method identity changes and receipt corruption. The saved official Odoo 20 opcode/name validator accepts it. These are source/contract tests, not native Enterprise ORM execution.

The existing actual Community 20 import/locking/JSON2 evidence for the merchandise data-action pattern remains separate. Community does not contain Enterprise Appointment, and no populated live native availability or authorized Enterprise executor was available in the recorded audit. Actual module import, Appointment method effects (including notifications and external calendar hooks), current slot/capacity behavior and concurrent native transaction acceptance still require that supported executor. No fake Appointment model is substituted for this acceptance.

A supported Online import route requires the tenant's existing import/Studio capabilities and administrator configuration; whether this module is acceptable to the current SaaS tenant must be verified there. No hosting migration, purchase, new access or live action creation is assumed or performed.
