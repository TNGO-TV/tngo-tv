declare global {
  namespace Cloudflare {
    interface Env {
      TNGO_PUBLIC_INDEXING_ENABLED?: string;
      ASSETS: Fetcher;
      DB: D1Database;
      BUCKET: R2Bucket;
      TNGO_EMBED_CLIENTS?: string;
      TNGO_STUDIO_DIRECTOR_ENABLED?: string;
      /** Trusted offline tenant-session gateway; never a browser URL or credential. */
      TNGO_DIRECTOR_OPLI?: Fetcher;
      TNGO_ZINZAN_ENABLED?: string;
      ZINZAN_TIMELINE_URL?: string;
      TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
      /** Cloudflare Email Sending (send_email binding), added by scripts/cloudflare-production-config.mjs. */
      EMAIL?: SendEmail;
      TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
      TNGO_MEDIA_RECOVERY_TOKEN?: string;
      /** "apply" (default) or "self-serve". See lib/domain/creator-signup.ts. */
      CREATOR_SIGNUP_MODE?: string;
      MUX_TOKEN_ID?: string;
      MUX_TOKEN_SECRET?: string;
      CLERK_WEBHOOK_SECRET?: string;
      TURNSTILE_SECRET_KEY?: string;
      NOTION_TOKEN?: string;
      POSTHOG_PROJECT_KEY?: string;
      TNGO_BACKUP_ENABLED?: string;
      TNGO_BACKUP_SHA256?: string;
      TNGO_BACKUP_UNTIL?: string;
      MUX_SIGNING_KEY_ID?: string;
      MUX_SIGNING_PRIVATE_KEY?: string;
      MUX_WEBHOOK_SECRET?: string;
      TNGO_SOCIAL_TOKEN_KEK_V1?: string;
      /** Current write version; older configured KEKs remain read-only for rotation. */
      TNGO_SOCIAL_TOKEN_KEK_VERSION?: string;
      TNGO_SOCIAL_TOKEN_KEK_V2?: string;
      YOUTUBE_OAUTH_CLIENT_ID?: string;
      YOUTUBE_OAUTH_CLIENT_SECRET?: string;
      SOCIAL_DISPATCH_ENABLED?: string;
      STRIPE_TEST_SECRET_KEY?: string;
      STRIPE_TEST_PUBLISHABLE_KEY?: string;
      STRIPE_TEST_WEBHOOK_SECRET?: string;
      STRIPE_TEST_CHECKOUT_ENABLED?: string;
      /** Site-wide: when true, visitor currency follows geo map + Stripe Adaptive Pricing. Launch default unset/false = USD only. */
      TNGO_GEO_CURRENCY_ENABLED?: string;
      /** Free viewing: see docs/SETTINGS.md. Unset keeps the owner's decided defaults. */
      TNGO_FREE_BLOCKED_ASNS?: string;
      TNGO_FREE_COUNTRIES?: string;
      TNGO_FREE_DAILY_DEVICE_VIDEOS?: string;
      TNGO_FREE_DAILY_IP_VIDEOS?: string;
      TNGO_FREE_MIN_BOT_SCORE?: string;
      TNGO_FREE_STRICT_COUNTRIES?: string;
      /** Pre-rolls for free viewers: longest spot and seconds before Skip. */
      TNGO_PREROLL_MAX_SECONDS?: string;
      TNGO_PREROLL_SKIP_AFTER_SECONDS?: string;
      TNGO_SPONSOR_READS_SHORT_MAX?: string;
      TNGO_SPONSOR_READS_LONG_MAX?: string;
      TNGO_SPONSOR_READS_LONG_MINUTES?: string;
      TNGO_SPONSOR_READ_MAX_SECONDS?: string;
      /** Optional override for Stripe Checkout adaptive_pricing[enabled]. null/unset follows TNGO_GEO_CURRENCY_ENABLED. */
      TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED?: string;
      /** Exactly "true" offers Zin.Zan to every channel; unset keeps it to the founding brands. */
      ZINZAN_OPEN_TO_ALL_CHANNELS?: string;
      ZINZAN_SHOPPER_ORIGIN?: string;
      ZINZAN_TANK_URL?: string;
      ZINZAN_TNGO_SERVICE_TOKEN?: string;
    }
  }
}

export {};
