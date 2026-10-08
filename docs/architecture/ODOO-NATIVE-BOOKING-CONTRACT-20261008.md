# Native Odoo booking execution contract — 8 October 2026

This plan extends the implemented native availability adapter, existing exact-account booking history, immutable measurements and pending local cancellation workflow. It does not replace Odoo scheduling or implement a second booking database.

## Existing transaction-owning path

The installed native template appointment.appointment_form (view 1447) posts to /appointment/{typeId}/submit with a native session CSRF token, selected datetime/duration/resources/capacity and customer questionnaire data. Native availability is supplied by /appointment/{typeId}/get_availability_data. The installed validation template (view 1448) posts cancellation to /calendar/{event.access_token}/cancel with partner_id and CSRF. These exact routes were read from installed source; no booking form was submitted.

Use that native controller as the first integration candidate once its server contract can be verified in an isolated Odoo test database. The reservation method must consume the native selected slot and perform its own current availability/capacity check; the TNGo availability observation must not become a promise of a reservation. Keep native CSRF and session protections. Never reuse the service API key as a browser session, copy the owner's session into application code, bind a Clerk account merely by a matching email, or expose event/attendee access tokens in customer API responses.

The native form has no demonstrated stable TNGo request identifier or Clerk-subject field. Before enabling it, bind a trusted native customer to the verified application account and establish a durable operation identifier that the same native transaction records. Repeated requests must resolve to the same event or be rejected as conflicting input. After a timeout, reconcile that identifier; do not issue another creation blindly. An isolated two-request contention test must prove that overlapping requests cannot overbook the selected staff/resource. This test is still required even though the controller runs in one transaction.

## Native single-method extension if the controller cannot provide the contract

If the existing native controller cannot carry the required ownership and idempotency contract, the extension belongs beside the native Odoo booking logic. Its single native transaction must validate website/company and current customer/instructor assignment, compare the current slot/capacity and any expected source version, claim a unique scoped request key plus payload hash, execute Odoo's actual booking method, and persist the resulting event identity. It must return confirmed/request/unknown outcomes without inventing paid status. That is a required contract, not a claim that an unobserved RPC method already exists.

The current tenant's public model documentation exposes calendar_get_available_slots and appointment status actions; it does not expose an atomic create-if-available method carrying these arguments. The audit also inspected appointment resource, slot, invite and booking-line APIs, rather than assuming the type model was the only possible entry point. No generic write or sequence of separate JSON2 calls has been added.

Odoo documents each JSON2 call as a separate transaction and advises combining dependent operations in one native method. A dedicated native module is its documented extension mechanism when no suitable method exists. The current SaaS/custom-module execution path and installed enterprise server implementation still need to be established before writing such an extension against real internals. [Official JSON2 transaction documentation](https://www.odoo.com/documentation/19.0/developer/reference/external_api.html#transaction).

## Cancellation semantics and acceptance

The exposed calendar.event.action_cancel_meeting(partner_ids) method is attendee-aware. Its installed documentation says meetings with more than the responsible user and one other attendee may retain the event and remove only cancelling attendees. Therefore a successful action response cannot automatically be translated to whole-event cancellation. calendar.attendee.do_decline is likewise an attendee response, not proof that the appointment's capacity has been released.

The native cancellation operation must validate the exact current customer/booker or permitted attendee, event/type/site mapping, source revision and native cancellation cutoff inside the native transaction. Give the cancellation a stable request identity; repeated or lost acknowledgements reconcile to the existing result. Record attendee cancellation separately from whole-event cancellation when native semantics require it. Keep the existing local request pending until native evidence confirms the relevant outcome; do not cancel other attendees or infer refunds.

Acceptance must include two customers competing for one capacity unit, identical and conflicting idempotency replays, lost acknowledgements, account/instructor revocation, rescheduling/source changes during cancellation, cutoff expiry, group attendee cancellation, and separate payment/refund reconciliation. Instructor monthly fee stays zero and measured-data tariffs stay null. The universal 18% gross rule applies only after authoritative paid-booking evidence exists.

Current evidence is under docs/testing/evidence/ODOO-APPOINTMENT-AVAILABILITY-20261008. Missing current appointment types is configuration still to supply, not a reason to discard or restart the implementation.
