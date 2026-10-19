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
      MUX_SIGNING_KEY_ID?: string;
      MUX_SIGNING_PRIVATE_KEY?: string;
      TNGO_SOCIAL_TOKEN_KEK_V1?: string;
      YOUTUBE_OAUTH_CLIENT_ID?: string;
      YOUTUBE_OAUTH_CLIENT_SECRET?: string;
      GOOGLE_DRIVE_OAUTH_CLIENT_ID?: string;
      GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?: string;
      SOCIAL_DISPATCH_ENABLED?: string;
      STRIPE_TEST_SECRET_KEY?: string;
      STRIPE_TEST_WEBHOOK_SECRET?: string;
      STRIPE_TEST_CHECKOUT_ENABLED?: string;
      /** "test" only on the isolated tngo-tv-test Worker. */
      TNGO_ENVIRONMENT?: string;
      /** Isolated test site only: API key for the pinned Odoo test copy (shop back office). */
      ODOO_TEST_COPY_API_KEY?: string;
      TNGO_SHOP_ODOO_PRICELIST_ID?: string;
      TNGO_SHOP_ODOO_CARRIER_ID?: string;
      TNGO_SHOP_ODOO_JOURNAL_ID?: string;
      TNGO_TEST_APPOINTMENT_TYPE_ID?: string;
      TNGO_TEST_APPOINTMENT_STAFF_ID?: string;
    }
  }
}

export {};
