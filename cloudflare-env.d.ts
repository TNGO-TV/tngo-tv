declare global {
  namespace Cloudflare {
    interface Env {
      ASSETS: Fetcher;
      DB: D1Database;
      BUCKET: R2Bucket;
      TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
      TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
      CLOUDFLARE_ACCOUNT_ID?: string;
      CLOUDFLARE_STREAM_API_TOKEN?: string;
      CLOUDFLARE_STREAM_WEBHOOK_SECRET?: string;
      CLOUDFLARE_STREAM_CUSTOMER_CODE?: string;
    }
  }
}

export {};
