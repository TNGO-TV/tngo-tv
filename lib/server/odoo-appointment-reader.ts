import { sha256Hex } from "./crypto";
import { CommerceError } from "../domain/commerce-policy";

/** Actual installed Odoo20 schema, inspected through fields_get and /doc-bearer.
 * Only fixed read methods are accepted. No create/write/action or arbitrary RPC. */
export type AppointmentRead = {
 model: "website" | "appointment.type" | "calendar.event" | "appointment.booking.line" | "res.users" | "appointment.resource" | "res.partner";
 method: "read" | "calendar_get_available_slots";
 args: { ids: number[]; fields?: string[]; start_utc?: string; end_utc?: string; context: { allowed_company_ids: [1]; website_id: 1; active_test: false } };
};
export type AppointmentReader = (request: AppointmentRead) => Promise<unknown>;
export type NativeBookingMapping = {
 schemaVersion: 1; organizationId: "org_tngo"; companyId: 1; websiteId: 1;
 eventId: number; appointmentTypeId: number; customerPartnerId: number;
 customerAccountUserId: string; instructorChannelId: string;
 scheduleBasedOn: "users" | "resources"; assignmentId: number; mappingRevision: number;
};
export type NativeBookingObservation = {
 schemaVersion: 1; organizationId: "org_tngo"; companyId: 1; websiteId: 1;
 nativeEventId: number; nativeTypeId: number; nativePartnerId: number; customerAccountUserId: string;
 instructorChannelId: string; assignmentId: number; scheduleBasedOn: "users" | "resources"; mappingRevision: number;
 status: "request" | "booked" | "attended" | "no_show" | "cancelled"; startsAt: string; endsAt: string;
 sourceUpdatedAt: string; sourceSha256: string; observedAt: string;
 payment: "not_required" | "unverified"; nativeCurrency: null; grossMinor: null;
};
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const ref = (v: unknown): number | null => positive(v) ? v : Array.isArray(v) && positive(v[0]) ? v[0] : null;
const ids = (v: unknown): number[] => {
 if (!Array.isArray(v) || v.some(n => !positive(n)) || new Set(v).size !== v.length || v.length > 1000)
  throw new CommerceError("NATIVE_BOOKING_EVIDENCE_INVALID", 503);
 return v;
};
const nativeDate = (v: unknown): string => {
 if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(v))
  throw new CommerceError("NATIVE_BOOKING_TIME_INVALID", 503);
 const milliseconds = Date.parse(v.replace(" ", "T") + "Z");
 if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0,19)!==v.slice(0,19).replace(" ","T")) throw new CommerceError("NATIVE_BOOKING_TIME_INVALID", 503);
 return new Date(milliseconds).toISOString();
};
function mapping(value: NativeBookingMapping) {
 if (!object(value) || Object.keys(value).sort().join(" ") !== "appointmentTypeId assignmentId companyId customerAccountUserId customerPartnerId eventId instructorChannelId mappingRevision organizationId scheduleBasedOn schemaVersion websiteId"
  || value.schemaVersion !== 1 || value.organizationId !== "org_tngo" || value.companyId !== 1 || value.websiteId !== 1
  || ![value.eventId,value.appointmentTypeId,value.customerPartnerId,value.assignmentId,value.mappingRevision].every(positive)
  || !/^clerk:user_[A-Za-z0-9]{1,180}$/.test(value.customerAccountUserId)
  || !/^[A-Za-z0-9_-]{1,200}$/.test(value.instructorChannelId)
  || !["users","resources"].includes(value.scheduleBasedOn))
  throw new CommerceError("NATIVE_BOOKING_MAPPING_INVALID", 503);
}
const EVENT_FIELDS = ["id","active","appointment_type_id","appointment_booker_id","appointment_status","start","stop",
 "booking_line_ids","write_date"];
const TYPE_FIELDS = ["id","active","website_id","schedule_based_on","staff_user_ids","resource_ids","has_payment_step","write_date"];
/** The mapping reader is installed by trusted server composition, never customer input. */
export function createOdooAppointmentReader(options: {
 read: AppointmentReader; mappings: { get(eventId: number): Promise<NativeBookingMapping | null> }; now?: () => number;
}) {
 if (typeof window !== "undefined" || typeof options?.read !== "function" || typeof options?.mappings?.get !== "function")
  throw new CommerceError("NATIVE_BOOKING_READER_UNAVAILABLE", 503);
 const now = options.now ?? Date.now;
 const context = { allowed_company_ids: [1] as [1], website_id: 1 as const, active_test: false as const };
 async function readOne(model: AppointmentRead["model"], id: number, fields: string[]) {
  const result = await options.read({ model, method: "read", args: { ids: [id], fields, context } });
  if (!Array.isArray(result) || result.length !== 1 || !object(result[0]) || result[0].id !== id)
   throw new CommerceError("NATIVE_BOOKING_EVIDENCE_UNAVAILABLE", 503);
  return result[0];
 }
 async function source(eventId: number): Promise<NativeBookingObservation | null> {
  if (!positive(eventId)) throw new CommerceError("INVALID_BOOKING_ID");
  const m = await options.mappings.get(eventId); if (!m) return null; mapping(m);
  if (m.eventId !== eventId) throw new CommerceError("NATIVE_BOOKING_MAPPING_INVALID", 503);
  // Neither appointment.type nor calendar.event has company_id in this tenant.
  const website = await readOne("website",1,["id","company_id"]);
  if (ref(website.company_id) !== 1) throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  const type = await readOne("appointment.type",m.appointmentTypeId,TYPE_FIELDS);
  if (typeof type.has_payment_step !== "boolean" || typeof type.active !== "boolean" || ref(type.website_id) !== 1 || type.schedule_based_on !== m.scheduleBasedOn
   || !ids(m.scheduleBasedOn === "users" ? type.staff_user_ids : type.resource_ids).includes(m.assignmentId))
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  const assignment = await readOne(m.scheduleBasedOn === "users" ? "res.users" : "appointment.resource",m.assignmentId,
   ["id","active","company_id"]);
  if (typeof assignment.active !== "boolean" || ref(assignment.company_id) !== 1)
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  const partner = await readOne("res.partner",m.customerPartnerId,["id","active","company_id"]);
  // Native contacts may be shared; exact server-owned subject mapping is still mandatory.
  if (typeof partner.active !== "boolean" || (partner.company_id !== false && ref(partner.company_id) !== 1))
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  const event = await readOne("calendar.event",eventId,EVENT_FIELDS);
  if (ref(event.appointment_type_id) !== m.appointmentTypeId || ref(event.appointment_booker_id) !== m.customerPartnerId
   || !["request","booked","attended","no_show","cancelled"].includes(String(event.appointment_status))
   || (event.active !== true && event.appointment_status !== "cancelled"))
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  if(event.appointment_status!=="cancelled"&&(!type.active||!assignment.active||!partner.active))
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED",409);
  const lineIds = ids(event.booking_line_ids);
  if (!lineIds.length || lineIds.length > 100) throw new CommerceError("NATIVE_BOOKING_EVIDENCE_INVALID", 503);
  const lines = await options.read({model:"appointment.booking.line",method:"read",args:{ids:lineIds,
   fields:["id","calendar_event_id","appointment_type_id","appointment_user_id","appointment_resource_id","capacity_reserved"],context}});
  if (!Array.isArray(lines) || lines.length !== lineIds.length || lines.some(l=>!object(l)||!lineIds.includes(Number(l.id)))
   || new Set(lines.map(l=>l.id)).size !== lineIds.length
   || !lines.every(l=>ref(l.calendar_event_id)===eventId&&ref(l.appointment_type_id)===m.appointmentTypeId&&positive(l.capacity_reserved))
   || !lines.some(l=>ref(m.scheduleBasedOn==="users"?l.appointment_user_id:l.appointment_resource_id)===m.assignmentId))
   throw new CommerceError("NATIVE_BOOKING_SCOPE_CHANGED", 409);
  const startsAt=nativeDate(event.start),endsAt=nativeDate(event.stop),sourceUpdatedAt=nativeDate(event.write_date);
  if(endsAt<=startsAt||Date.parse(endsAt)-Date.parse(startsAt)>7*86400000||Date.parse(sourceUpdatedAt)>now()+300000)
   throw new CommerceError("NATIVE_BOOKING_TIME_INVALID",503);
  // Avoid accepting an event/type/mapping changed during the multi-read observation.
  const fresh=await readOne("calendar.event",eventId,EVENT_FIELDS);
  const freshType=await readOne("appointment.type",m.appointmentTypeId,TYPE_FIELDS);
  const freshMapping=await options.mappings.get(eventId);
  if(JSON.stringify(event)!==JSON.stringify(fresh)||JSON.stringify(type)!==JSON.stringify(freshType)||JSON.stringify(m)!==JSON.stringify(freshMapping))
   throw new CommerceError("NATIVE_BOOKING_SOURCE_CHANGED",409);
  const value={schemaVersion:1 as const,organizationId:"org_tngo" as const,companyId:1 as const,websiteId:1 as const,
   nativeEventId:eventId,nativeTypeId:m.appointmentTypeId,nativePartnerId:m.customerPartnerId,customerAccountUserId:m.customerAccountUserId,
   instructorChannelId:m.instructorChannelId,assignmentId:m.assignmentId,scheduleBasedOn:m.scheduleBasedOn,mappingRevision:m.mappingRevision,
   status:event.appointment_status as NativeBookingObservation["status"],startsAt,endsAt,sourceUpdatedAt,
   payment:type.has_payment_step===true?"unverified" as const:"not_required" as const,nativeCurrency:null,grossMinor:null};
  return {...value,sourceSha256:await sha256Hex(JSON.stringify(value)),observedAt:new Date(now()).toISOString()};
 }
 return {
  get:source,
  /** Deliberately no reserve/create method: native generic create is not proof of
   * atomic availability validation or a provider idempotency contract. */
  capabilities:Object.freeze({companyId:1,websiteId:1,reservation:"native_atomic_contract_unverified",
   availabilityMethod:"appointment.type.calendar_get_available_slots",dataTariff:null}),
 };
}
