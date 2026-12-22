import { env } from "cloudflare:workers";

/** Switches the app reads when it opens. TNGO_APP_STORE=off takes the Store out without a new build. */
export function GET() {
  const store = (env as unknown as { TNGO_APP_STORE?: string }).TNGO_APP_STORE;
  return Response.json(
    { store: store?.trim().toLowerCase() !== "off" },
    { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } },
  );
}
