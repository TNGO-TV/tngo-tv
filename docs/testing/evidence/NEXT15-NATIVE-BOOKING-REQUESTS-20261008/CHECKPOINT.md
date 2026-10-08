# Authenticated native booking request composition

Source: lib/server/instructor-booking-requests.ts. Builds on the existing audited booking reader, current offering/availability mapping, Instructor profile gate, operation journal and root's exact-receipt/final-authority fixes. No route/UI, schema, credential or tenant configuration change.

Public service contract:
- prepareReservation(user, {requestId, accountScope, instructorSlug, startsAt, endsAt, capacity, query:{startUtc,endUtc,timezone}})
- prepareCancellation(user, {requestId, accountScope, bookingId})
- advance(user, operationId, accountScope)
- get(user, operationId, accountScope)

All methods return the journal's private-safe operation projection. The caller must retain requestId and accountScope for retry. Native event/type/customer IDs, source hashes, actor data, mapping revisions and receipt bodies are constructed inside the authenticated server and are not public inputs.

The factory receives the primary D1 session, existing fixed AppointmentReader, actual native availability adapter, protected server-owned offering mappings, and optional fixed native executor. No executor means no native execution or successful reservation claim. Root owns endpoint/UI integration; same-origin/body limits/private no-store response handling remain required there.

Reservation re-reads actual available slots, matches the exact selected interval/capacity and current account scope, rechecks local reviewed Instructor and native mapping after awaits, then journals the server-owned request. Cancellation starts from the exact existing account-owned audited booking, reads its current native source and exactly one assignment line, derives reserved capacity, rechecks both reads, persists only the verified native observation, and binds the request to that source. Public Instructor withdrawal does not prevent an owned cancellation.

Same-request retries return the already verified journal operation instead of constructing a changed payload after a slot is consumed or cancellation updates the native revision. A changed effect under the same request ID rejects. Completion reads the returned native event with the exact previously authorized offering mapping through the existing Appointment reader and persists its audited observation; a native receipt alone never creates confirmed state.

Verification: 131 focused cases passed; nonincremental TypeScript and focused lint pass. New composition coverage includes actual migrated SQLite/audit/outbox and the real existing native reader/availability implementations over synthetic native rows. Mutation executor remains explicitly synthetic. These are implementation contracts, not actual Enterprise Appointment or Online execution acceptance.

Fixture setup initially used an owner field from a different fixture; corrected to an explicit synthetic owner membership so real review triggers remain active. A dependency-loader collision was corrected by loading only actual service imports. No production authorization rules were weakened.

Remaining work continues: fixed reservation data action and authenticated native transport, safe claim-before-call recovery, endpoint/UI composition, actual Enterprise slot/reservation/cancellation/concurrency proof and installed Online capability acceptance. No new hosting assumption or live action installation was made.
