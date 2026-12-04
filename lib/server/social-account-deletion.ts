import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMediaBucket } from "./storage";
import { SocialError } from "../domain/social";
import { muxSocial } from "./social-stories";

export function socialDeletionConfigured() {
  return Boolean((env as unknown as { CLERK_WEBHOOK_SECRET?: string }).CLERK_WEBHOOK_SECRET);
}
export async function verifySocialAccountEvent(body: Uint8Array, headers: Headers) {
  const secret = (env as unknown as { CLERK_WEBHOOK_SECRET?: string }).CLERK_WEBHOOK_SECRET;
  if (!secret) throw new SocialError("ACCOUNT_DELETION_NOT_CONFIGURED", 503);
  const eventId = headers.get("svix-id") ?? "",
    timestamp = headers.get("svix-timestamp") ?? "",
    signatures = (headers.get("svix-signature") ?? "").split(" ");
  if (
    !/^[A-Za-z0-9_\-]{1,200}$/.test(eventId) ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    throw new SocialError("INVALID_SIGNATURE", 401);
  let keyBytes: Uint8Array;
  try {
    keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  } catch {
    throw new SocialError("ACCOUNT_DELETION_NOT_CONFIGURED", 503);
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = new TextEncoder().encode(
    eventId + "." + timestamp + "." + new TextDecoder().decode(body),
  );
  for (const item of signatures) {
    const [version, value] = item.split(",");
    if (version !== "v1" || !value) continue;
    try {
      const signature = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
      if (await crypto.subtle.verify("HMAC", key, signature, signed)) return;
    } catch {
      /* Other signatures may match a rotating key. */
    }
  }
  throw new SocialError("INVALID_SIGNATURE", 401);
}
/** Idempotent, authenticated Clerk deletion. Hide first; retain cleanup pointers until every private asset is erased. */
export async function eraseSocialAccount(accountUserId: string) {
  const db = getD1(),
    profile = await db
      .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
      .bind(accountUserId)
      .first<{ id: string }>();
  if (!profile) return;
  await db
    .prepare("UPDATE social_profiles SET status='deleted',name='',bio='',updated_at=? WHERE id=?")
    .bind(new Date().toISOString(), profile.id)
    .run();
  let cursor = "";
  for (;;) {
    const rows = await db
      .prepare(
        "SELECT id,mux_asset_id FROM social_stories WHERE profile_id=? AND id>? AND mux_asset_id IS NOT NULL ORDER BY id LIMIT 100",
      )
      .bind(profile.id, cursor)
      .all<{ id: string; mux_asset_id: string }>();
    if (!rows.results?.length) break;
    for (const row of rows.results) {
      await muxSocial("assets/" + encodeURIComponent(row.mux_asset_id), "DELETE");
      cursor = row.id;
    }
  }
  cursor = "";
  for (;;) {
    const rows = await db
      .prepare(
        "SELECT object_key FROM social_images WHERE profile_id=? AND object_key>? UNION ALL SELECT object_key FROM social_stories WHERE profile_id=? AND object_key>? ORDER BY object_key LIMIT 500",
      )
      .bind(profile.id, cursor, profile.id, cursor)
      .all<{ object_key: string }>();
    if (!rows.results?.length) break;
    await getMediaBucket().delete(rows.results.map((r) => r.object_key));
    cursor = rows.results.at(-1)!.object_key;
  }
  await db.prepare("DELETE FROM social_profiles WHERE id=?").bind(profile.id).run();
}
