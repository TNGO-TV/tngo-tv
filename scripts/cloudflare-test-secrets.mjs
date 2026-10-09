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
if (out.CLERK_PUBLISHABLE_KEY && out.CLERK_SECRET_KEY) out.TNGO_CLERK_ENABLED = "true";
if (out.STRIPE_TEST_SECRET_KEY && out.STRIPE_TEST_WEBHOOK_SECRET) out.STRIPE_TEST_CHECKOUT_ENABLED = "true";
process.stdout.write(JSON.stringify(out));
