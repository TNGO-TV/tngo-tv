declare global {
  namespace Cloudflare {
    interface Env {
      ASSETS: Fetcher;
      DB: D1Database;
      BUCKET: R2Bucket;
      TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
      TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
      TNGO_MEDIA_RECOVERY_TOKEN?: string;
      TNGO_BROADCAST_CAPTURE_ENABLED?: string;
      TNGO_BROADCAST_CAPTURE_TOKEN?: string;
      TNGO_BROADCAST_CAPTURE_OWNER_EMAIL?: string;
      TNGO_ODOO_CATALOG_TOKEN?: string;
      TNGO_ODOO_CRM_TOKEN?: string;
      TNGO_ODOO_COMMERCE_TOKEN?: string;
      TNGO_ODOO_CRM_INTAKE_ENABLED?: string;
      TNGO_ODOO_CRM_ROUTES_JSON?: string;
      /** "apply" (default) or "self-serve". See lib/domain/creator-signup.ts. */
      CREATOR_SIGNUP_MODE?: string;
      CLOUDFLARE_ACCOUNT_ID?: string;
      CLOUDFLARE_STREAM_API_TOKEN?: string;
      CLOUDFLARE_STREAM_WEBHOOK_SECRET?: string;
      CLOUDFLARE_STREAM_CUSTOMER_CODE?: string;
      MUX_TOKEN_ID?: string;
      MUX_TOKEN_SECRET?: string;
      CLERK_WEBHOOK_SECRET?: string;
      MUX_SIGNING_KEY_ID?: string;
      MUX_TOKEN_ID?: string;
      MUX_TOKEN_SECRET?: string;
      MUX_SIGNING_PRIVATE_KEY?: string;
      TNGO_SOCIAL_TOKEN_KEK_V1?: string;
      YOUTUBE_OAUTH_CLIENT_ID?: string;
      YOUTUBE_OAUTH_CLIENT_SECRET?: string;
      GOOGLE_DRIVE_OAUTH_CLIENT_ID?: string;
      GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?: string;
      SOCIAL_DISPATCH_ENABLED?: string;
      STRIPE_TEST_SECRET_KEY?: string;
      STRIPE_TEST_PUBLISHABLE_KEY?: string;
      STRIPE_TEST_WEBHOOK_SECRET?: string;
      STRIPE_TEST_CHECKOUT_ENABLED?: string;
      /** Site-wide: when true, visitor currency follows geo map + Stripe Adaptive Pricing. Launch default unset/false = USD only. */
      TNGO_GEO_CURRENCY_ENABLED?: string;
      /** Optional override for Stripe Checkout adaptive_pricing[enabled]. null/unset follows TNGO_GEO_CURRENCY_ENABLED. */
      TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED?: string;
      /** "test" only on the isolated tngo-tv-test Worker. */
      TNGO_ENVIRONMENT?: string;
      /** Isolated test site only: API key for the pinned Odoo test copy (shop back office). */
      ODOO_TEST_COPY_API_KEY?: string;
      /** Academy Odoo target: "test" (default) or "live". Live refused unless ACADEMY_ODOO_ALLOW_LIVE=true. */
      ACADEMY_ODOO_TARGET?: string;
      /** Must be "true" to allow live target — owner approval required. Default refuse. */
      ACADEMY_ODOO_ALLOW_LIVE?: string;
      ACADEMY_ODOO_LIVE_DB?: string;
      ACADEMY_ODOO_LIVE_UUID?: string;
      ACADEMY_ODOO_COMPANY_ID?: string;
      ACADEMY_ODOO_COMPANY_NAME?: string;
      ACADEMY_ODOO_WEBSITE_ID?: string;
      ACADEMY_ODOO_CHANNEL_TAG_GROUP?: string;
      ACADEMY_ODOO_INSTRUCTORS_TEAM?: string;
      ACADEMY_ODOO_ACADEMY_TEAM?: string;
      ACADEMY_ODOO_CACHE_TTL_MS?: string;
      /** Bearer token for POST /api/academy/odoo/invalidate-cache */
      ACADEMY_ODOO_WEBHOOK_TOKEN?: string;
      /** HMAC secret for Teach on TNGO lead tokens (no PII). Falls back to Odoo test key material. */
      ACADEMY_INSTRUCTOR_LEAD_TOKEN_SECRET?: string;
      /** Optional Odoo product.pricelist id in USD for Academy orders (does not change company fiscal country). */
      ACADEMY_ODOO_USD_PRICELIST_ID?: string;
      TNGO_SHOP_ODOO_PRICELIST_ID?: string;
      TNGO_SHOP_ODOO_CARRIER_ID?: string;
      TNGO_SHOP_ODOO_JOURNAL_ID?: string;
      TNGO_TEST_APPOINTMENT_TYPE_ID?: string;
      TNGO_TEST_APPOINTMENT_STAFF_ID?: string;
    }
  }
}

export {};
