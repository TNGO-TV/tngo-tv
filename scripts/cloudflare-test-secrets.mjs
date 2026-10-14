// Builds the settings JSON for the tngo-tv-test Worker from TEST_* environment
// variables (GitHub secrets). Only test-mode values are accepted: live Stripe or
// Clerk production keys are refused so the test site can never take real money.
const env = process.env;
const out = {};
const take = (name, value, pattern, label) => {
  if (!value) return;
  if (!pattern.test(value.trim())) { console.error(`${label}: not in the expected test-mode format (starts with ${value.trim().slice(0, 8)}…, length ${value.trim().length}). Nothing was configured.`); process.exit(1); }
  value = value.trim();
  out[name] = value;
};
take("CLERK_PUBLISHABLE_KEY", env.TEST_CLERK_PUBLISHABLE_KEY, /^pk_test_[A-Za-z0-9+/=_$-]+$/, "Clerk publishable key");
take("CLERK_SECRET_KEY", env.TEST_CLERK_SECRET_KEY, /^sk_test_[A-Za-z0-9_]+$/, "Clerk secret key");
take("STRIPE_TEST_SECRET_KEY", env.TEST_STRIPE_SECRET_KEY, /^(sk|rk)_test_[A-Za-z0-9_]+$/, "Stripe secret key");
take("STRIPE_TEST_WEBHOOK_SECRET", env.TEST_STRIPE_WEBHOOK_SECRET, /^whsec_[A-Za-z0-9+/=_]+$/, "Stripe webhook secret");
// QA instructor session on the Odoo test copy (free bookings).
take("TNGO_TEST_APPOINTMENT_TYPE_ID", env.TEST_APPOINTMENT_TYPE_ID, /^[1-9][0-9]{0,9}$/, "Appointment type id");
take("TNGO_TEST_APPOINTMENT_STAFF_ID", env.TEST_APPOINTMENT_STAFF_ID, /^[1-9][0-9]{0,9}$/, "Appointment staff id");
// QA studio owner (a Clerk development user created for the test site).
take("TNGO_CLERK_OWNER_USER_ID", env.TEST_OWNER_USER_ID, /^user_[A-Za-z0-9]+$/, "QA owner user id");
// Odoo TEST copy key: the app pins it to tngo-tv-test-12102026.odoo.com and checks the database UUID.
take("ODOO_TEST_COPY_API_KEY", env.TEST_ODOO_API_KEY, /^[A-Za-z0-9_-]{20,200}$/, "Odoo test copy key");
// Per-deploy token for pushing the Odoo product catalogue into the test site.
take("TNGO_ODOO_CATALOG_TOKEN", env.TEST_CATALOG_TOKEN, /^[a-f0-9]{64}$/, "Catalogue token");
// Enquiry routing receipt read from the Odoo test copy during this deploy (teams and stages).
if (env.TEST_CRM_ROUTES_JSON) {
  try { const routes = JSON.parse(env.TEST_CRM_ROUTES_JSON); if (routes.schemaVersion !== 1 || !Array.isArray(routes.routes)) throw new Error(); }
  catch { console.error("CRM routing receipt: not valid JSON. Nothing was configured."); process.exit(1); }
  out.TNGO_ODOO_CRM_ROUTES_JSON = env.TEST_CRM_ROUTES_JSON;
  out.TNGO_ODOO_CRM_INTAKE_ENABLED = "true";
}
// Same PostHog project as the live site. The test Worker already sets TNGO_ENVIRONMENT=test.
// A personal key (phx_) is refused. The value is never printed.
if (env.TEST_POSTHOG_PROJECT_KEY) {
  const posthogKey = env.TEST_POSTHOG_PROJECT_KEY.trim();
  if (!/^phc_[A-Za-z0-9]+$/.test(posthogKey)) {
    console.error("PostHog project key: not a PostHog project key. Nothing was configured.");
    process.exit(1);
  }
  out.POSTHOG_PROJECT_KEY = posthogKey;
}
if (out.CLERK_PUBLISHABLE_KEY && out.CLERK_SECRET_KEY) out.TNGO_CLERK_ENABLED = "true";
if (out.STRIPE_TEST_SECRET_KEY && out.STRIPE_TEST_WEBHOOK_SECRET) out.STRIPE_TEST_CHECKOUT_ENABLED = "true";
process.stdout.write(JSON.stringify(out));
