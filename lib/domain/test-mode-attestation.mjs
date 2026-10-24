// This receipt describes modes only. Never include credentials, key fragments,
// owner identity or provider responses in it. It does not attest provider health.
export const TEST_MODE_KEYS = Object.freeze([
  "TNGO_ENVIRONMENT", "TNGO_CLERK_ENABLED", "CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY",
  "STRIPE_TEST_CHECKOUT_ENABLED", "STRIPE_TEST_SECRET_KEY", "STRIPE_TEST_WEBHOOK_SECRET",
  "ACADEMY_ODOO_TARGET", "ACADEMY_ODOO_ALLOW_LIVE",
]);

export function testModeAttestation(settings) {
  const value = name => typeof settings[name] === "string" ? settings[name].trim() : "";
  const flag = name => ["true", "false"].includes(value(name));
  const publicKey = value("CLERK_PUBLISHABLE_KEY") || value("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  const secretKey = value("CLERK_SECRET_KEY");
  const clerkAbsent = !publicKey && !secretKey && value("TNGO_CLERK_ENABLED") === "false";
  const clerkTest = /^pk_test_[A-Za-z0-9+/=]+$/.test(publicKey)
    && /^sk_test_[A-Za-z0-9]+$/.test(secretKey)
    && (!value("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY") || /^pk_test_[A-Za-z0-9+/=]+$/.test(value("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY")));
  const stripeKey = value("STRIPE_TEST_SECRET_KEY"), webhook = value("STRIPE_TEST_WEBHOOK_SECRET");
  const stripeAbsent = !stripeKey && !webhook && value("STRIPE_TEST_CHECKOUT_ENABLED") === "false";
  // A disabled checkout flag is not permission to retain a live key: other
  // existing billing handlers independently consume this same credential.
  const stripeTest = /^(sk|rk)_test_[A-Za-z0-9_]+$/.test(stripeKey)
    && (!webhook || /^whsec_[A-Za-z0-9+/=_]+$/.test(webhook))
    && (value("STRIPE_TEST_CHECKOUT_ENABLED") !== "true" || Boolean(webhook));
  const checks = {
    environmentTest: value("TNGO_ENVIRONMENT") === "test",
    clerkTestOnly: flag("TNGO_CLERK_ENABLED") && (clerkAbsent || clerkTest),
    stripeTestOnly: flag("STRIPE_TEST_CHECKOUT_ENABLED") && (stripeAbsent || stripeTest),
    academyTestOnly: ["", "test"].includes(value("ACADEMY_ODOO_TARGET"))
      && ["", "false"].includes(value("ACADEMY_ODOO_ALLOW_LIVE")),
  };
  return { schemaVersion: 1, safe: Object.values(checks).every(Boolean), ...checks };
}
