# Preserve verified native advertising currency

The shared original allocation function labels its output USD. Advertising accepts an explicitly verified two-decimal native currency, including ZAR, so its wrapper must retain that currency in the immutable allocation receipt. The correction overrides the label with observation.currency; integer 18% gross/refund arithmetic is unchanged. Existing ZAR regression now asserts the stored allocation currency as well as its totals.

56 focused tests, nonincremental TypeScript and focused lint pass. No native currency, company fiscal settings, tariff or provider changes.
