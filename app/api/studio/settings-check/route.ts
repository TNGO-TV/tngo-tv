import { muxCredentialShape } from "../../../../lib/server/mux-credentials";
import { env } from "cloudflare:workers";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireStudioOwner } from "../../../../lib/server/studio";

const names = [
  "ASSETS",
  "BRAND_PACK_SIGNING_SECRET",
  "BUCKET",
  "TNGO_STUDIO_READER",
  "TNGO_STUDIO_HANDOFF_SECRET",
  "CHAT_LOG",
  "DB",
  "EMAIL",
  "IMAGES",
  "MUX_SIGNING_KEY_ID",
  "MUX_SIGNING_PRIVATE_KEY",
  "MUX_TOKEN_ID",
  "MUX_TOKEN_SECRET",
  "MUX_WEBHOOK_SECRET",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "POSTHOG_PROJECT_KEY",
  "SHOP_2A_API_KEY",
  "SHOP_2A_PAYMENT_PROVIDER",
  "SOCIAL_DISPATCH_ENABLED",
  "STRIPE_TEST_CHECKOUT_ENABLED",
  "STRIPE_TEST_PUBLISHABLE_KEY",
  "STRIPE_TEST_SECRET_KEY",
  "STRIPE_TEST_WEBHOOK_SECRET",
  "TNGO_BACKUP_ENABLED",
  "TNGO_BACKUP_SHA256",
  "TNGO_BACKUP_UNTIL",
  "TNGO_BOOTSTRAP_OWNER_EMAIL",
  "TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID",
  "TNGO_E2EE_ENABLED",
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
  "TNGO_SOCIAL_TOKEN_KEK_VERSION",
  "TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED",
  "TNGO_STUDIO_DIRECTOR_ENABLED",
  "TNGO_APP_STORE",
  "TNGO_ALERTS_ANDROID_ACCOUNT",
  "TNGO_ALERTS_IOS_KEY",
  "TNGO_ALERTS_IOS_KEY_ID",
  "TNGO_ALERTS_IOS_TEAM_ID",
  "TNGO_PUBLIC_INDEXING_ENABLED",
  "TNGO_DIRECTOR_OPLI",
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
  "TNGO_VAULT_URL",
  "TNGO_VAULT_INGEST_TOKEN",
  "TRIGGER_CUSTOMER_ISSUER",
  "TRIGGER_CUSTOMER_CLIENT_ID",
  "TRIGGER_CUSTOMER_MOBILE_CLIENT_ID",
  "TRIGGER_CUSTOMER_ORG_ID",
  "TRIGGER_OWNER_SUBJECTS",
  "TRIGGER_SESSION_SECRET",
  "TRIGGER_AUTH_STATE",
  "TRIGGER_ACCOUNT_ADMIN",
  "TNGO_EXTERNAL_ERASURE_ADAPTER",
  "TRIGGER_ACCOUNT_API_URL",
  "TRIGGER_ACCOUNT_API_APP_KEY",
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
  const muxTokenShape = muxCredentialShape(
    typeof bindings.MUX_TOKEN_ID === "string" ? bindings.MUX_TOKEN_ID : undefined,
    typeof bindings.MUX_TOKEN_SECRET === "string" ? bindings.MUX_TOKEN_SECRET : undefined,
  );
  return Response.json(
    { settings, muxTokenShape },
    { headers: { "cache-control": "private, no-store" } },
  );
}
