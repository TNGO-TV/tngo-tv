// Task 8 (bookings) acceptance on the ISOLATED test site: a signed-in customer sees an
// instructor's free slots (from the Odoo test copy's Appointments), books one, sees it in
// their bookings, and the Odoo calendar event exists; then cancels and Odoo shows it cancelled.
// Env: TEST_CLERK_PUBLISHABLE_KEY, TEST_CLERK_SECRET_KEY, CLOUDFLARE_API_TOKEN, TEST_ODOO_API_KEY, RUN_ID
import { chromium } from "playwright";
import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";

const SITE = "https://tngo-tv-test.zenas-capetown.workers.dev", D1_ID = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const ODOO_HOST = "tngo-tv-qa-20261009.odoo.com", ODOO_UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const OWNER_EMAIL = "tngo-qa-owner+clerk_test@example.com";
const run = (process.env.RUN_ID ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, "").slice(-12);
const email = `tngo-booker-${run}+clerk_test@example.com`;
const evidence = { site: SITE, run, steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, ...detail }); console.log(`[booking] ${step}`, JSON.stringify(detail)); };
for (const key of ["TEST_CLERK_PUBLISHABLE_KEY", "TEST_CLERK_SECRET_KEY", "CLOUDFLARE_API_TOKEN", "TEST_ODOO_API_KEY"]) if (!process.env[key]) throw new Error(`${key} missing`);
process.env.CLERK_PUBLISHABLE_KEY = process.env.TEST_CLERK_PUBLISHABLE_KEY;
process.env.CLERK_SECRET_KEY = process.env.TEST_CLERK_SECRET_KEY;
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${ODOO_HOST}`);
  if (url.host !== ODOO_HOST) throw new Error("Refusing non-test Odoo host");
  const r = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1], active_test: false }, ...body }),
    headers: { authorization: `Bearer ${process.env.TEST_ODOO_API_KEY.trim()}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-qa-20261009" } });
  const t = await r.text(); if (!r.ok) throw new Error(`${model}.${method} ${r.status}: ${t.slice(0, 200)}`); return JSON.parse(t);
}
let accountId;
async function d1(sql, params = []) {
  accountId ??= (await (await fetch("https://api.cloudflare.com/client/v4/accounts", { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } })).json()).result?.[0]?.id;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${D1_ID}/query`, { method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
  const b = await r.json(); if (!r.ok || !b.success) throw new Error(`D1 ${r.status} ${JSON.stringify(b.errors ?? b)}`); return b.result?.[0]?.results ?? [];
}
const sha = async text => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))).map(b => b.toString(16).padStart(2, "0")).join("");
if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== ODOO_UUID) throw new Error("Unexpected Odoo database");

// Test database: a verified, active instructor channel with a verified profile.
const now = new Date().toISOString(), channel = `qa_instructor_${run}`, slug = `qa-instructor-${run}`;
await d1("INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')");
await d1("INSERT OR IGNORE INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('qa_owner_membership','org_tngo',?,'owner','active')", [OWNER_EMAIL]);
await d1("INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES(?,'org_tngo',?,?,'instructor','verified','active')", [channel, slug, `QA Instructor ${run} (test)`]);
await d1("INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,template_key,template_version,terms_version,created_by,updated_by) VALUES(?,'org_tngo','active','standard_channel_v1',1,'qa_terms','qa-acceptance','qa-acceptance')", [channel]);
await d1("INSERT INTO academy_instructor_profiles(channel_id,organization_id,display_name,headline,created_by,updated_by) VALUES(?,'org_tngo',?,'Test instructor',?,?)", [channel, `QA Instructor ${run}`, OWNER_EMAIL, OWNER_EMAIL]);
const proof = JSON.stringify({ source: "qa-acceptance", run });
await d1("UPDATE academy_instructor_profiles SET verification_status='verified',status='active',verification_evidence_json=?,verification_evidence_sha256=?,verified_by=?,verified_at=?,updated_by=?,version=version+1 WHERE channel_id=?",
  [proof, await sha(proof), OWNER_EMAIL, now, OWNER_EMAIL, channel]);
note("instructor-seeded", { channel, slug });

const user = await (await fetch("https://api.clerk.com/v1/users", { method: "POST", headers: { authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, "content-type": "application/json" },
  body: JSON.stringify({ email_address: [email], skip_password_requirement: true, first_name: "TNGO", last_name: `Booker ${run}` }) })).json();
if (!user.id) throw new Error("Clerk user not created");
await clerkSetup();
const browser = await chromium.launch();
const page = await browser.newPage();
const inPage = (path, method = "GET", body) => page.evaluate(async ([path, method, body]) => {
  const r = await fetch(path, { method, cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, method, body]);
try {
  await setupClerkTestingToken({ page });
  await page.goto(SITE + "/sign-in");
  await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } });
  await page.goto(SITE + "/account/bookings");

  // 1. Free slots for the next two weeks, read from Odoo Appointments.
  const start = new Date(Date.now() + 86400000); start.setUTCHours(0, 0, 0, 0);
  const window = { startUtc: start.toISOString(), endUtc: new Date(start.getTime() + 14 * 86400000).toISOString(), timezone: "UTC", capacity: 1 };
  const slots = await inPage(`/api/account/instructors/${slug}/availability`, "POST", window);
  if (slots.status !== 200 || !slots.body?.slots?.length || !slots.body.canReserve) throw new Error("No bookable slots: " + JSON.stringify(slots).slice(0, 400));
  const slot = slots.body.slots[0];
  note("slots-from-odoo", { count: slots.body.slots.length, first: slot.startsAt });

  // 2. Book it.
  const reserved = await inPage("/api/account/bookings/operations", "POST", { action: "reserve", requestId: `qa-booking-${run}-0000000000`, accountScope: slots.body.accountScope, instructorSlug: slug,
    startsAt: slot.startsAt, endsAt: slot.endsAt, capacity: slot.capacity, query: { startUtc: slots.body.startUtc, endUtc: slots.body.endUtc, timezone: slots.body.timezone } });
  if (reserved.status !== 200) throw new Error("Reservation failed: " + JSON.stringify(reserved).slice(0, 400));
  const list = await inPage("/api/account/bookings");
  const booking = list.body?.bookings?.find?.(b => b.startsAt === slot.startsAt) ?? list.body?.records?.[0] ?? list.body?.bookings?.[0];
  if (!booking) throw new Error("Booking not listed: " + JSON.stringify(list).slice(0, 400));
  const [event] = await odoo("calendar.event", "search_read", { domain: [["appointment_type_id.name", "=", "TNGO instructor session (test)"], ["start", "=", slot.startsAt.slice(0, 19).replace("T", " ")]], fields: ["id", "name", "start", "stop", "appointment_status", "user_id", "appointment_booker_id"], limit: 1 });
  if (!event || event.appointment_status !== "booked") throw new Error("Odoo event missing: " + JSON.stringify(event));
  note("booked-in-odoo", { operation: reserved.body?.status ?? reserved.body?.operation?.status, booking: booking.status ?? booking.state, odooEvent: event.id, start: event.start, staff: event.user_id?.[1], status: event.appointment_status });

  // 3. Cancel it.
  const bookingId = booking.bookingId ?? booking.id;
  const cancelled = await inPage("/api/account/bookings/operations", "POST", { action: "cancel", requestId: `qa-cancel-${run}-00000000000`, accountScope: slots.body.accountScope, bookingId });
  if (cancelled.status !== 200) throw new Error("Cancellation failed: " + JSON.stringify(cancelled).slice(0, 400));
  const [after] = await odoo("calendar.event", "read", { ids: [event.id], fields: ["appointment_status", "active"] });
  if (after.appointment_status !== "cancelled") throw new Error("Odoo event not cancelled: " + JSON.stringify(after));
  note("cancelled-in-odoo", { odooEvent: event.id, status: after.appointment_status });
  evidence.result = "PASS";
} catch (error) {
  evidence.result = "FAIL"; evidence.error = String(error?.message ?? error).slice(0, 700); evidence.lastUrl = page.url(); process.exitCode = 1;
} finally {
  await browser.close();
  console.log("ACCEPTANCE_EVIDENCE " + JSON.stringify(evidence));
}
