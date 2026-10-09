// Isolated test site only: free instructor bookings with Odoo Appointments as the calendar.
// The app's existing availability, request journal, observation and booking lists are
// reused; the missing pieces are supplied here with standard Odoo methods only:
//  - a customer <-> instructor offering (one QA appointment type and staff member),
//  - a booking executor that creates/cancels the Odoo calendar.event, tagged with the
//    app's operation key so a retry finds the same event instead of creating another.
import { CommerceError } from "../domain/commerce-policy";
import type { BookingOperationRequest, NativeBookingOperationReceipt } from "../domain/booking-operations";
import type { BookingAppComposition } from "./booking-app-http";
import type { NativeBookingExecutor } from "./instructor-booking-operations";
import type { AppointmentReader } from "./odoo-appointment-reader";
import { createOdooAppointmentAvailability, type AppointmentOfferingMapping } from "./odoo-appointment-availability";
import { createOdooAppointmentAvailabilityTransport } from "./odoo-appointment-availability-transport";
import { createTngoNativeCommerceInterface } from "./odoo-native-commerce";
import { ODOO_TEST_COPY, createOdooClaims, createOdooSalesBackoffice, createPinnedOdooCall, type OdooClaim, type ShopOdooCall } from "./merchandise-stripe-odoo";
type Database = D1Database | D1DatabaseSession;
type Row = Record<string, unknown>;
function fail(code: string, status = 409): never { throw new CommerceError(code, status); }
const quiet = { allowed_company_ids: [1], website_id: 1, mail_create_nosubscribe: true, mail_create_nolog: true, tracking_disable: true, no_mail_to_attendees: true, dont_notify: true, mail_notify_author: false };
const odooTime = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");
const marker = (key: string) => `[tngo-op:${key}]`;
const idOf = (value: unknown) => { const id = Array.isArray(value) ? value[0] : value; if (!Number.isSafeInteger(id) || Number(id) < 1) fail("NATIVE_ID_INVALID"); return Number(id); };

/** Standard-method executor: create or cancel the Odoo calendar event for one journaled operation. */
export function createStandardBookingExecutor(options: { call: ShopOdooCall; claim: OdooClaim }): NativeBookingExecutor {
  const { call, claim } = options;
  async function find(request: BookingOperationRequest) {
    if (request.kind === "cancel") {
      const [event] = await call("calendar.event", "read", { ids: [request.nativeEventId!], fields: ["id", "appointment_status", "active", "appointment_booker_id"], context: { ...quiet, active_test: false } }) as Row[];
      return event && event.appointment_status === "cancelled" ? idOf(event.id) : null;
    }
    const found = await call("calendar.event", "search_read", { domain: [["description", "ilike", marker(request.operationKey)], ["active", "in", [true, false]]], fields: ["id"], limit: 2, context: quiet }) as Row[];
    if (found.length > 1) fail("NATIVE_BOOKING_AMBIGUOUS");
    return found.length ? idOf(found[0].id) : null;
  }
  const receipt = (request: BookingOperationRequest, requestSha256: string, nativeEventId: number): NativeBookingOperationReceipt =>
    ({ schemaVersion: 1, operationKey: request.operationKey, requestSha256, kind: request.kind, nativeEventId, status: request.kind === "cancel" ? "cancelled" : "booked", mode: "test" });
  async function lookup(request: BookingOperationRequest, requestSha256: string) {
    const id = await find(request);
    return id ? receipt(request, requestSha256, id) : null;
  }
  async function execute(request: BookingOperationRequest, requestSha256: string) {
    return claim("booking:" + request.operationKey.slice(-64), async () => {
      const existing = await find(request);
      if (existing) return receipt(request, requestSha256, existing);
      const m = request.mapping;
      if (request.kind === "cancel") {
        const [event] = await call("calendar.event", "read", { ids: [request.nativeEventId!], fields: ["id", "appointment_booker_id", "appointment_type_id"], context: { ...quiet, active_test: false } }) as Row[];
        if (!event || idOf(event.appointment_booker_id) !== m.customerPartnerId || idOf(event.appointment_type_id) !== m.appointmentTypeId) fail("NATIVE_BOOKING_SCOPE_CHANGED");
        await call("calendar.event", "write", { ids: [request.nativeEventId!], vals: { appointment_status: "cancelled", active: false }, context: quiet });
        return receipt(request, requestSha256, request.nativeEventId!);
      }
      const created = await call("calendar.event", "create", { vals_list: [{
        name: "TNGO instructor session (test)", appointment_type_id: m.appointmentTypeId, appointment_booker_id: m.customerPartnerId,
        partner_ids: [[6, 0, [m.customerPartnerId]]], // Resource bookings carry no staff user (Odoo would otherwise default the API user as organiser).
        user_id: m.scheduleBasedOn === "users" ? m.assignmentId : false, start: odooTime(request.startsAt), stop: odooTime(request.endsAt),
        appointment_status: "booked", description: `<p>Booked in the TNGO app ${marker(request.operationKey)}</p>`,
        booking_line_ids: [[0, 0, { ...(m.scheduleBasedOn === "users" ? { appointment_user_id: m.assignmentId } : { appointment_resource_id: m.assignmentId }), capacity_reserved: request.capacity, capacity_used: request.capacity }]],
      }], context: quiet }) as unknown[];
      return receipt(request, requestSha256, idOf(created[0]));
    });
  }
  return { supportedKinds: ["reserve", "cancel"], lookup, execute, recoverClaimed: execute };
}

/** One QA appointment type and resource serve every verified instructor on the test site. */
export function testSiteBookingComposition(settings: Record<string, string | undefined>, db: Database): BookingAppComposition | undefined {
  if (settings.TNGO_ENVIRONMENT !== "test") return undefined;
  const apiKey = settings.ODOO_TEST_COPY_API_KEY?.trim() ?? "";
  const typeId = Number(settings.TNGO_TEST_APPOINTMENT_TYPE_ID), staffId = Number(settings.TNGO_TEST_APPOINTMENT_STAFF_ID), journalId = Number(settings.TNGO_SHOP_ODOO_JOURNAL_ID);
  if (!apiKey || ![typeId, staffId, journalId].every(value => Number.isSafeInteger(value) && value > 0)) return undefined;
  const call = createPinnedOdooCall({ ...ODOO_TEST_COPY, apiKey }), claim = createOdooClaims(db);
  const office = createOdooSalesBackoffice({ call, journalId, claim });
  const read: AppointmentReader = request => call(request.model, request.method, request.args as unknown as Row);
  const mappings = {
    async get(accountUserId: string, instructorChannelId: string): Promise<AppointmentOfferingMapping | null> {
      const channel = await db.prepare("SELECT id FROM channels WHERE id=? AND organization_id='org_tngo' AND channel_type='instructor' AND verification_status='verified' AND publishing_status='active'").bind(instructorChannelId).first();
      if (!channel) return null;
      const customerPartnerId = await office.partnerFor(accountUserId, true);
      return { schemaVersion: 1, organizationId: "org_tngo", companyId: 1, websiteId: 1, appointmentTypeId: typeId, customerPartnerId: customerPartnerId!,
        customerAccountUserId: accountUserId, instructorChannelId, scheduleBasedOn: "resources", assignmentId: staffId, mappingRevision: 1 };
    },
    async readiness() { return { reserve: true, cancel: true }; },
  };
  const availabilityOptions = { read, availability: createOdooAppointmentAvailabilityTransport({ origin: ODOO_TEST_COPY.origin }), mappings };
  const native = createTngoNativeCommerceInterface({ db, availability: availabilityOptions,
    bookingRequests: { read, availability: createOdooAppointmentAvailability(availabilityOptions), mappings, native: createStandardBookingExecutor({ call, claim }) } });
  return { db, native };
}
