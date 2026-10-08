import { CommerceError } from "../domain/commerce-policy";
import { getCustomerContext } from "./customer-context";
import type { createOdooAppointmentAvailability } from "./odoo-appointment-availability";
type Database = D1Database | D1DatabaseSession;
type NativeResult = Awaited<ReturnType<ReturnType<typeof createOdooAppointmentAvailability>["get"]>>;
type NativeReader = (account: string, input: unknown) => Promise<NativeResult>;
type Instructor = { id: string; slug: string; displayName: string; channelVersion: number; workspaceVersion: number; profileVersion: number };
export type InstructorAvailability = {
 instructor: { slug: string; name: string }; accountScope: string;
 status: "available" | "none"; timezone: string; startUtc: string; endUtc: string;
 observedAt: string; capacity: number; slots: Array<{ startsAt: string; endsAt: string; capacity: number }>;
 canReserve: boolean;
};
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const instant = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
function account() {
 const user = getCustomerContext()?.user;
 if (!user || !/^clerk:user_[A-Za-z0-9]{1,180}$/.test(user.accountUserId)) throw new CommerceError("ACCOUNT_REQUIRED", 401);
 return user.accountUserId;
}
/** Reuses the native calendar reader; this service never reserves a slot or estimates a price. */
export function createInstructorAvailability(options: { db: Database; native: NativeReader; canReserve?: boolean; readiness?:(account:string,channel:string)=>Promise<{reserve:boolean;cancel:boolean}>; now?: () => number }) {
 if (typeof window !== "undefined") throw new CommerceError("SERVER_ONLY", 403);
 const now = options.now ?? Date.now;
 const instructor = (slug: string) => options.db.prepare(`
  SELECT c.id,c.slug,p.display_name AS displayName,c.version AS channelVersion,
   w.version AS workspaceVersion,p.version AS profileVersion
  FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
  JOIN academy_instructor_profiles p ON p.channel_id=c.id AND p.organization_id=c.organization_id
  WHERE c.organization_id='org_tngo' AND c.slug=? AND c.channel_type='instructor'
   AND c.verification_status='verified' AND c.publishing_status='active'
   AND w.status='active' AND w.template_key='standard_channel_v1'
   AND p.verification_status='verified' AND p.status='active'
  LIMIT 1`).bind(slug).first<Instructor>();
 return { async get(slug: string, input: unknown): Promise<InstructorAvailability> {
  const subject = account();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 160) throw new CommerceError("INSTRUCTOR_NOT_FOUND", 404);
  if (!object(input) || Object.keys(input).sort().join(" ") !== "capacity endUtc startUtc timezone"
   || !instant(input.startUtc) || !instant(input.endUtc) || typeof input.timezone !== "string"
   || input.timezone.length > 100 || !Number.isSafeInteger(input.capacity) || Number(input.capacity) < 1 || Number(input.capacity) > 100)
   throw new CommerceError("AVAILABILITY_QUERY_INVALID");
  const start = Date.parse(input.startUtc), end = Date.parse(input.endUtc), stamp = now();
  if (start < stamp || start > stamp + 366 * 86400000 || end <= start || end - start > 31 * 86400000)
   throw new CommerceError("AVAILABILITY_WINDOW_INVALID");
  let timezone: string;
  try { timezone = new Intl.DateTimeFormat("en", { timeZone: input.timezone }).resolvedOptions().timeZone; }
  catch { throw new CommerceError("AVAILABILITY_QUERY_INVALID"); }
  const before = await instructor(slug);
  if (!before) throw new CommerceError("INSTRUCTOR_NOT_FOUND", 404);
  const value = await options.native(subject, { ...input, instructorChannelId: before.id });
  // Native readers already validate full company/site/customer/assignment authority.
  // Bound the final projection and recheck current local identity after the remote reads.
  if (!value || value.schemaVersion !== 1 || value.organizationId !== "org_tngo" || value.companyId !== 1 || value.websiteId !== 1
   || value.instructorChannelId !== before.id || !digest(value.accountScope) || !digest(value.sourceSha256)
   || value.startUtc !== input.startUtc || value.endUtc !== input.endUtc || value.timezone !== timezone
   || value.capacity !== input.capacity || !instant(value.observedAt) || Date.parse(value.observedAt) < stamp - 60000
   || Date.parse(value.observedAt) > now() + 5000 || !Array.isArray(value.slots) || value.slots.length > 5000
   || value.status !== (value.slots.length ? "available" : "none"))
   throw new CommerceError("AVAILABILITY_EVIDENCE_INVALID", 503);
  const seen = new Set<string>();
  for (const slot of value.slots) {
   if (!instant(slot.startsAt) || !instant(slot.endsAt) || slot.startsAt >= slot.endsAt || slot.capacity !== input.capacity
    || Date.parse(slot.startsAt) < Math.max(start, now()) || Date.parse(slot.endsAt) > end
    || seen.has(slot.startsAt + ":" + slot.endsAt)) throw new CommerceError("AVAILABILITY_EVIDENCE_INVALID", 503);
   seen.add(slot.startsAt + ":" + slot.endsAt);
  }
  const ready=options.readiness?await options.readiness(subject,before.id):{reserve:true,cancel:true};
  if (subject !== account()) throw new CommerceError("ACCOUNT_CHANGED", 401);
  const current = await instructor(slug);
  if (!current) throw new CommerceError("INSTRUCTOR_NOT_FOUND", 404);
  if (JSON.stringify(before) !== JSON.stringify(current)) throw new CommerceError("INSTRUCTOR_CHANGED", 409);
  return { instructor: { slug: current.slug, name: current.displayName }, accountScope: value.accountScope,
   status: value.slots.length ? "available" : "none", timezone, startUtc: input.startUtc, endUtc: input.endUtc,
   observedAt: value.observedAt, capacity: Number(input.capacity),
   slots: value.slots.map(slot => ({ startsAt: slot.startsAt, endsAt: slot.endsAt, capacity: slot.capacity }))
    .sort((a,b) => a.startsAt.localeCompare(b.startsAt) || a.endsAt.localeCompare(b.endsAt)),
   canReserve: options.canReserve === true && ready.reserve === true };
 }};
}
