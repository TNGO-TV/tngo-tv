import { env } from "cloudflare:workers";
import { publicAnalyticsConfig } from "../../../../../lib/domain/product-analytics";

export async function GET() {
  const config = publicAnalyticsConfig(env as { POSTHOG_PROJECT_KEY?: string; TNGO_ENVIRONMENT?: string });
  return Response.json(config, { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
