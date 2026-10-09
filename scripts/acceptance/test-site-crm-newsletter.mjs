// Task 8 acceptance on the ISOLATED test site: a public TNGO enquiry becomes an
// Odoo CRM lead on the right team, and a signed-in newsletter sign-up becomes an
// Odoo mailing contact, then opts out. Odoo test copy only; no production.
// Env: TEST_CLERK_PUBLISHABLE_KEY, TEST_CLERK_SECRET_KEY, CLOUDFLARE_API_TOKEN, TEST_ODOO_API_KEY, RUN_ID
import { chromium } from "playwright";
import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";

const SITE = "https://tngo-tv-test.zenas-capetown.workers.dev", D1_ID = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const ODOO_HOST = "tngo-tv-qa-20261009.odoo.com", ODOO_UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const run = (process.env.RUN_ID ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, "").slice(-12);
const email = `tngo-crm-${run}+clerk_test@example.com`;
const evidence = { site: SITE, run, steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, ...detail }); console.log(`[crm] ${step}`, JSON.stringify(detail)); };
for (const key of ["TEST_CLERK_PUBLISHABLE_KEY", "TEST_CLERK_SECRET_KEY", "CLOUDFLARE_API_TOKEN", "TEST_ODOO_API_KEY"]) if (!process.env[key]) throw new Error(`${key} missing`);
process.env.CLERK_PUBLISHABLE_KEY = process.env.TEST_CLERK_PUBLISHABLE_KEY;
process.env.CLERK_SECRET_KEY = process.env.TEST_CLERK_SECRET_KEY;

async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${ODOO_HOST}`);
  if (url.host !== ODOO_HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${process.env.TEST_ODOO_API_KEY.trim()}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-qa-20261009" } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}
let accountId;
async function d1(sql, params = []) {
  accountId ??= (await (await fetch("https://api.cloudflare.com/client/v4/accounts", { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } })).json()).result?.[0]?.id;
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${D1_ID}/query`, {
    method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(`D1 ${response.status} ${JSON.stringify(body.errors ?? body)}`);
  return body.result?.[0]?.results ?? [];
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== ODOO_UUID) throw new Error("Unexpected Odoo database");
// The TNGO platform channel receives TNGO enquiries (test database only).
await d1("INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')");
await d1("INSERT OR IGNORE INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('channel_tngo_originals','org_tngo','tngo-originals','TNGO Originals','platform','verified','active')");

const browser = await chromium.launch();
const page = await browser.newPage();
const inPage = (path, method = "GET", body, headers = {}) => page.evaluate(async ([path, method, body, headers]) => {
  const r = await fetch(path, { method, cache: "no-store", headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, method, body, headers]);
try {
  // 1. Public enquiry -> Odoo CRM lead.
  await page.goto(SITE + "/advertise");
  const ready = await inPage("/api/v1/tngo-enquiries");
  if (!ready.body?.available) throw new Error("Enquiry intake not available: " + JSON.stringify(ready.body).slice(0, 300));
  const submitted = await inPage("/api/v1/tngo-enquiries", "POST", { intent: "creator", name: `TNGO CRM QA ${run}`, replyEmail: `crm-qa-${run}@example.com`,
    country: "South Africa", subject: `Creator partnership test ${run}`, message: "Automated test enquiry from the isolated test site. Please ignore.", consentConfirmed: true, website: "" },
    { "idempotency-key": `qa-enquiry-${run}-0000000000` });
  if (submitted.status !== 201 || !submitted.body?.reference) throw new Error("Enquiry not accepted: " + JSON.stringify(submitted));
  const reference = submitted.body.reference;
  let lead;
  for (let i = 0; i < 10 && !lead; i++) { [lead] = await odoo("crm.lead", "search_read", { domain: [["x_tngo_enquiry_ref", "=", reference]], fields: ["id", "name", "team_id", "stage_id", "contact_name", "email_from", "country_id", "x_tngo_enquiry_hash"] }); if (!lead) await wait(3000); }
  if (!lead) throw new Error("No Odoo lead for " + reference);
  if (lead.team_id?.[1] !== "Creator Partnerships") throw new Error("Wrong CRM team: " + JSON.stringify(lead.team_id));
  const delivered = await d1("SELECT count(*) AS n FROM audit_events WHERE action='odoo.enquiry.delivered' AND json_extract(payload_json,'$.leadId')=?", [lead.id]);
  if (delivered[0].n !== 1) throw new Error("App receipt missing for lead " + lead.id);
  note("enquiry-to-odoo-lead", { reference, lead: lead.id, team: lead.team_id?.[1], stage: lead.stage_id?.[1], contact: lead.contact_name, country: lead.country_id?.[1] ?? null, appReceipt: true });

  // 2. Signed-in newsletter sign-up -> Odoo mailing contact; then opt out.
  const user = await (await fetch("https://api.clerk.com/v1/users", { method: "POST", headers: { authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email_address: [email], skip_password_requirement: true, first_name: "TNGO", last_name: `CRM ${run}` }) })).json();
  if (!user.id) throw new Error("Clerk user not created");
  await clerkSetup(); await setupClerkTestingToken({ page });
  await page.goto(SITE + "/sign-in");
  await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } });
  await page.goto(SITE + "/account");
  const save = async (subscribed, n) => {
    const current = (await inPage("/api/v1/newsletter-preferences")).body;
    const result = await inPage("/api/v1/newsletter-preferences", "POST", { preferenceScope: current.preferenceScope, expectedVersion: current.version, subscribed, consentConfirmed: subscribed },
      { "idempotency-key": `qa-newsletter-${run}-${n}-000000` });
    if (result.status !== 201) throw new Error("Newsletter save failed: " + JSON.stringify(result).slice(0, 300));
  };
  const contact = async () => {
    const [list] = await odoo("mailing.list", "search_read", { domain: [["name", "=", "TNGO newsletter (test)"]], fields: ["id"] });
    const [c] = list ? await odoo("mailing.contact", "search_read", { domain: [["email", "=", email.toLowerCase()]], fields: ["id"] }) : [];
    const [s] = c ? await odoo("mailing.subscription", "search_read", { domain: [["contact_id", "=", c.id], ["list_id", "=", list.id]], fields: ["opt_out"] }) : [];
    return c && s ? { contact: c.id, list: list.id, optOut: s.opt_out } : null;
  };
  await save(true, 1);
  let state; for (let i = 0; i < 10; i++) { state = await contact(); if (state?.optOut === false) break; await wait(3000); }
  if (state?.optOut !== false) throw new Error("Newsletter contact not subscribed in Odoo: " + JSON.stringify(state));
  note("newsletter-subscribed-in-odoo", state);
  await save(false, 2);
  for (let i = 0; i < 10; i++) { state = await contact(); if (state?.optOut === true) break; await wait(3000); }
  if (state?.optOut !== true) throw new Error("Newsletter opt-out not in Odoo: " + JSON.stringify(state));
  note("newsletter-opted-out-in-odoo", state);
  evidence.result = "PASS";
} catch (error) {
  evidence.result = "FAIL"; evidence.error = String(error?.message ?? error).slice(0, 600); evidence.lastUrl = page.url(); process.exitCode = 1;
} finally {
  await browser.close();
  console.log("ACCEPTANCE_EVIDENCE " + JSON.stringify(evidence));
}
