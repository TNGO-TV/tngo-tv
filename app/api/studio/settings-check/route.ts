import { env } from "cloudflare:workers";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireStudioOwner } from "../../../../lib/server/studio";

const names = [
  "ASSETS",
  "AWS_ACCESS_KEY_ID",
  "AWS_REGION",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "BUCKET",
  "CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
  "CLERK_WEBHOOK_SECRET",
  "DB",
  "GOOGLE_DRIVE_OAUTH_CLIENT_ID",
  "GOOGLE_DRIVE_OAUTH_CLIENT_SECRET",
  "IMAGES",
  "MUX_SIGNING_KEY_ID",
  "MUX_SIGNING_PRIVATE_KEY",
  "MUX_TOKEN_ID",
  "MUX_TOKEN_SECRET",
  "MUX_WEBHOOK_SECRET",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "NOTION_TOKEN",
  "POSTHOG_PROJECT_KEY",
  "SES_CONFIGURATION_SET",
  "SES_EVENT_TOKEN",
  "SES_FROM_EMAIL",
  "SES_OWNER_EMAIL",
  "SOCIAL_DISPATCH_ENABLED",
  "STRIPE_TEST_CHECKOUT_ENABLED",
  "STRIPE_TEST_PUBLISHABLE_KEY",
  "STRIPE_TEST_SECRET_KEY",
  "STRIPE_TEST_WEBHOOK_SECRET",
  "TNGO_BACKUP_ENABLED",
  "TNGO_BACKUP_SHA256",
  "TNGO_BACKUP_UNTIL",
  "TNGO_BOOTSTRAP_OWNER_EMAIL",
  "TNGO_BROADCAST_CAPTURE_ENABLED",
  "TNGO_BROADCAST_CAPTURE_OWNER_EMAIL",
  "TNGO_BROADCAST_CAPTURE_TOKEN",
  "TNGO_CLERK_ENABLED",
  "TNGO_CLERK_OWNER_USER_ID",
  "TNGO_FREE_BLOCKED_ASNS",
  "TNGO_FREE_COUNTRIES",
  "TNGO_FREE_DAILY_DEVICE_VIDEOS",
  "TNGO_FREE_DAILY_IP_VIDEOS",
  "TNGO_FREE_MIN_BOT_SCORE",
  "TNGO_FREE_STRICT_COUNTRIES",
  "TNGO_GEO_CURRENCY_ENABLED",
  "TNGO_MEDIA_RECOVERY_TOKEN",
  "TNGO_MEDIA_SOURCE_SIGNING_SECRET",
  "TNGO_PREROLL_MAX_SECONDS",
  "TNGO_PREROLL_SKIP_AFTER_SECONDS",
  "TNGO_SPONSOR_READS_SHORT_MAX",
  "TNGO_SPONSOR_READS_LONG_MAX",
  "TNGO_SPONSOR_READS_LONG_MINUTES",
  "TNGO_SPONSOR_READ_MAX_SECONDS",
  "TNGO_SOCIAL_TOKEN_KEK_V1",
  "TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED",
  "TURNSTILE_SECRET_KEY",
  "YOUTUBE_OAUTH_CLIENT_ID",
  "YOUTUBE_OAUTH_CLIENT_SECRET",
  "TNGO_EMBED_CLIENTS",
  "TNGO_ZINZAN_ENABLED",
  "ZINZAN_TIMELINE_URL",
  "ZINZAN_OPEN_TO_ALL_CHANNELS",
  "ZINZAN_SHOPPER_ORIGIN",
  "ZINZAN_TANK_URL",
  "ZINZAN_TNGO_SERVICE_TOKEN",
];

export async function GET(request: Request) {
  if (!getCustomerContext()?.user) {
    return Response.json(
      { error: "AUTHENTICATION_REQUIRED" },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const bindings = env as unknown as Record<string, unknown>;
  const settings = names.map((name) => {
    const value = bindings[name];
    return {
      name,
      configured: typeof value === "string" ? value.trim().length > 0 : value != null,
    };
  });
  return Response.json({ settings }, { headers: { "cache-control": "private, no-store" } });
}
