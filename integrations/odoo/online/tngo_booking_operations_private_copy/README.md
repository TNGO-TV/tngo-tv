# Fixed private copy booking profile

This data-only Odoo 20 package is for the existing neutralized replacement database `aff2f581-1fb0-4b2d-b93a-286a0c4386bd` only. It updates the two installed test booking actions and adds one read-only availability action. It grants no access, creates no users, binds no public actions, and activates no payments, mail, or jobs. Never install it on production.

The profile requires website/company 1, synthetic appointment type/resource 1, customer 61, an unpublished active offering configured to UTC, one non-shareable unit-capacity resource, and `max_bookings=1`. Reservation uses native locks and checks both native availability and occupied booking-line capacity. Resource events explicitly omit an organizer, matching the observed native resource-booking form. Cancellation keeps exact event, participant, assignment, operation and receipt checks.

Availability must use the pinned read-only action. Odoo 20 JSON serialization formats datetime wall-clock values without preserving their timezone offset. Merely setting the offering or request context to UTC did not make raw `calendar_get_available_slots` output lossless in the observed database. The helper normalizes native aware instants before returning explicit ISO UTC strings, rejects subsecond values, and checks the fixed private fixture. Raw serialized appointment timestamps are not accepted as evidence of UTC.

Production action XML and production caller defaults remain separate. Private mapping evidence is rejected by the production parser. Current action hashes are strict; old failed acceptance databases are preserved rather than upgrading their evidence through a hash whitelist. The executable installation and acceptance receipts are in `docs/testing/evidence/BOOKING-CONNECTED-20261008`. SQLite files are retained and backed up on the VPS, with their hashes recorded separately.


## Precise cancellation revision source milestone

`actions/read_event.xml` is a new, **source-only, not installed** administrator-only,
unbound read action for the same UUID and owned synthetic resource fixture. It
returns the standard event snapshot with `write_date` explicitly formatted to all
six native fractional digits before JSON2 serialization. It performs read access
checks and validates company/site, test marker, customer, resource and the entire
single booking line. It does not write, lock, cancel, create receipts or grant access.

A future reviewed installation must resolve
`tngo_booking_operations_private_copy.read_private_booking_event`, verify the
exact source hash, and supply its discovered `eventSnapshotAction` descriptor to
the isolated JSON2 app. No action ID is assumed or installed by this change. The
transport verifies the helper XMLID, model 3714, group 5, unbound/unpublished state
and source hash before and after use. JSON2 app construction requires this
descriptor; appointment event reads cannot fall back to the lossy raw reader.
Production and session transports do not acquire the new private capability.

The existing shared reader/request and native cancellation guard still use their
original millisecond revision contract. The new helper preserves all six digits
on the wire; it adds no rounding or tolerance, changes neither mutation action
hash, and does not refresh any persisted request. A changed snapshot is rejected
by the existing repeated observation check. Existing operation
`booking_op_ce4c5ad8c2b5003d001271f0a57b3695c1d435083b207bffd32c910d8622e575`
must remain unchanged and cannot be retried with a substituted revision.

Pinned ORM/serializer source proves that the ordinary read path can discard
fractions required by the action contract. It does not prove that this caused
event 3's rejection: that event's precise revision and any intervening change
remain unobserved. Source regression completion is separate from original Task 5
native acceptance, cancellation, restored capacity, Los Angeles compatibility
and fixture restoration. Those require recovery of the same UUID and a separately
reviewed read-only recovery of exact event/receipt state before any next action.
