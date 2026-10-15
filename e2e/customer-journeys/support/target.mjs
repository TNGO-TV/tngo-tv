/** The only site these customer journeys may open. */
export const JOURNEY_ORIGIN = "https://tngotv.com";

/**
 * Refuse every host except the test site. Production (tngo.tv) is never a target.
 * @param {string} value
 */
export function assertJourneyTarget(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Customer journey target is not a URL.");
  }
  const host = url.hostname.toLowerCase();
  if (host === "tngo.tv" || host === "www.tngo.tv" || host.endsWith(".tngo.tv")) {
    throw new Error("Customer journeys refuse tngo.tv. They run on https://tngotv.com only.");
  }
  if (url.origin !== JOURNEY_ORIGIN || url.username || url.password) {
    throw new Error("Customer journeys only run on https://tngotv.com.");
  }
  return JOURNEY_ORIGIN;
}

/**
 * A saved Clerk session must not carry a production cookie.
 * @param {{ cookies?: Array<{ domain?: string }> }} state
 */
export function sessionCookies(state) {
  const cookies = Array.isArray(state?.cookies) ? state.cookies : [];
  if (cookies.length === 0) throw new Error("Saved test session is empty.");
  for (const cookie of cookies) {
    const domain = String(cookie.domain ?? "").replace(/^\./, "").toLowerCase();
    if (domain === "tngo.tv" || domain === "www.tngo.tv" || domain.endsWith(".tngo.tv")) {
      throw new Error("Saved test session includes a production cookie.");
    }
  }
  return cookies;
}
