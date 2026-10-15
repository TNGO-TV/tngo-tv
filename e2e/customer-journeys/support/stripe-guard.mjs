/**
 * @param {string | undefined} secret
 * @returns {"missing" | "live-key" | "not-test-key" | null}
 */
export function stripeKeyProblem(secret) {
  const value = secret?.trim() ?? "";
  if (!value) return "missing";
  if (/^(sk|rk)_live_/.test(value)) return "live-key";
  if (!/^(sk|rk)_test_/.test(value)) return "not-test-key";
  return null;
}

/**
 * @param {unknown} payload
 */
export function checkoutResponseProblem(payload) {
  if (!payload || typeof payload !== "object") return "checkout response was empty";
  const body = /** @type {{ checkout?: { mode?: string, url?: string }, redirectUrl?: string }} */ (payload);
  if (body.checkout?.mode !== "test") return "checkout mode is not test";
  const raw = body.redirectUrl || body.checkout?.url;
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return "checkout url is missing";
  }
  if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com" || url.username || url.password) {
    return "checkout host is not Stripe test checkout";
  }
  return null;
}

/**
 * @param {Array<{ livemode?: boolean, paid?: boolean }> | undefined} charges
 */
export function stripeChargeProblems(charges) {
  const problems = [];
  for (const charge of charges ?? []) {
    if (charge.livemode === true) problems.push("live charge seen");
    else if (charge.paid === true && charge.livemode !== false) problems.push("paid charge is not in test mode");
  }
  return problems;
}

/**
 * Read the newest Stripe charge with a test key. Never calls Stripe for a live key.
 * @param {string} secret
 * @param {typeof fetch} [fetchImpl]
 */
export async function readStripeTestProof(secret, fetchImpl = fetch) {
  const problem = stripeKeyProblem(secret);
  if (problem) throw new Error(`Stripe secret ${problem}. No Stripe call was made.`);
  const response = await fetchImpl("https://api.stripe.com/v1/charges?limit=5", {
    headers: { authorization: `Bearer ${secret}` },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Stripe charge read failed (${response.status}). Stopped before any payment.`);
  }
  const charges = Array.isArray(body?.data) ? body.data : [];
  const chargeProblems = stripeChargeProblems(charges);
  if (chargeProblems.length) throw new Error("Stripe returned a live or non-test charge. Stopped before any payment.");
  return { latestChargeId: charges[0]?.id ?? null, livemode: false };
}
