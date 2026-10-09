// Free instructor bookings on the test site: the Odoo calendar event is created once per
// journaled operation (a retry finds it by its operation key) and cancelled in place.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const policy = await load("lib/domain/commerce-policy.ts");
const api = await load("lib/server/test-site-bookings.ts", { ...policy, createOdooAppointmentAvailability: () => null, createOdooAppointmentAvailabilityTransport: () => null,
  createTngoNativeCommerceInterface: () => null, ODOO_TEST_COPY: {}, createOdooClaims: () => null, createOdooSalesBackoffice: () => null, createPinnedOdooCall: () => null });
const mapping = { schemaVersion: 1, organizationId: "org_tngo", companyId: 1, websiteId: 1, appointmentTypeId: 5, customerPartnerId: 70, customerAccountUserId: "clerk:user_a",
  instructorChannelId: "inst_1", scheduleBasedOn: "users", assignmentId: 2, mappingRevision: 1 };
const reserve = { kind: "reserve", operationKey: "tngo:booking:operation:" + "a".repeat(64), mapping, startsAt: "2026-10-20T09:00:00.000Z", endsAt: "2026-10-20T10:00:00.000Z", capacity: 1, nativeEventId: null };

function fakeOdoo() {
  const events = [], calls = [];
  const call = async (model, method, body) => {
    calls.push(method);
    assert.equal(model, "calendar.event");
    assert.equal(body.context.no_mail_to_attendees, true, "no invitations are mailed");
    if (method === "search_read") return events.filter(e => e.description.includes(body.domain[0][2]));
    if (method === "create") { const e = { id: 300 + events.length, active: true, ...body.vals_list[0] }; events.push(e); return [e.id]; }
    if (method === "read") return events.filter(e => body.ids.includes(e.id)).map(e => ({ ...e, appointment_booker_id: [e.appointment_booker_id, "p"], appointment_type_id: [e.appointment_type_id, "t"] }));
    if (method === "write") { for (const e of events.filter(e => body.ids.includes(e.id))) Object.assign(e, body.vals); return true; }
    throw new Error(method);
  };
  return { events, calls, call };
}

test("a reservation creates one Odoo event with the booking line, and replays find it", async () => {
  const odoo = fakeOdoo();
  const executor = api.createStandardBookingExecutor({ call: odoo.call, claim: (_k, task) => task() });
  assert.equal(await executor.lookup(reserve, "s".repeat(64)), null);
  const first = await executor.execute(reserve, "s".repeat(64));
  assert.deepEqual({ ...first, requestSha256: undefined }, { schemaVersion: 1, operationKey: reserve.operationKey, requestSha256: undefined, kind: "reserve", nativeEventId: 300, status: "booked", mode: "test" });
  const [event] = odoo.events;
  assert.equal(event.start, "2026-10-20 09:00:00"); assert.equal(event.stop, "2026-10-20 10:00:00");
  assert.equal(event.appointment_booker_id, 70); assert.equal(event.user_id, 2); assert.equal(event.appointment_status, "booked");
  assert.deepEqual(event.booking_line_ids[0][2], { appointment_user_id: 2, capacity_reserved: 1, capacity_used: 1 });
  assert.equal((await executor.execute(reserve, "s".repeat(64))).nativeEventId, 300);
  assert.equal(odoo.events.length, 1, "no second event");
  assert.equal((await executor.lookup(reserve, "s".repeat(64))).nativeEventId, 300);
});

test("a resource-based offering books the resource, not a user", async () => {
  const odoo = fakeOdoo();
  const executor = api.createStandardBookingExecutor({ call: odoo.call, claim: (_k, task) => task() });
  await executor.execute({ ...reserve, mapping: { ...mapping, scheduleBasedOn: "resources", assignmentId: 8 } }, "s".repeat(64));
  assert.equal(odoo.events[0].user_id, undefined);
  assert.deepEqual(odoo.events[0].booking_line_ids[0][2], { appointment_resource_id: 8, capacity_reserved: 1, capacity_used: 1 });
});

test("a cancellation marks the customer's own event cancelled and never touches another", async () => {
  const odoo = fakeOdoo();
  const executor = api.createStandardBookingExecutor({ call: odoo.call, claim: (_k, task) => task() });
  await executor.execute(reserve, "s".repeat(64));
  const cancel = { ...reserve, kind: "cancel", operationKey: "tngo:booking:operation:" + "b".repeat(64), nativeEventId: 300 };
  const result = await executor.execute(cancel, "c".repeat(64));
  assert.equal(result.status, "cancelled"); assert.equal(odoo.events[0].appointment_status, "cancelled"); assert.equal(odoo.events[0].active, false);
  const foreign = { ...cancel, operationKey: "tngo:booking:operation:" + "d".repeat(64), mapping: { ...mapping, customerPartnerId: 99 } };
  odoo.events[0].appointment_status = "booked";
  await assert.rejects(executor.execute(foreign, "e".repeat(64)), e => e.code === "NATIVE_BOOKING_SCOPE_CHANGED");
});
