import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { eraseChats } from "./chat";
import type { ChatLogNamespace } from "./chat-log";
import { getMediaBucket } from "./storage";
import { SocialError } from "../domain/social";
import { muxSocial } from "./social-stories";

/** External legacy lifecycle webhooks are not an identity-deletion authority after cutover. */
export function socialDeletionConfigured() {
  return false;
}
export async function verifySocialAccountEvent(
  _body: Uint8Array,
  _headers: Headers,
): Promise<void> {
  throw new SocialError("ACCOUNT_DELETION_NOT_CONFIGURED", 503);
}
/** Ends Social chat for a deleted account at once, the way leaving every chat
 * and switching off every device would. Safe to repeat. */
export async function eraseSocialChats(accountUserId: string) {
  const profile = await getD1()
    .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
    .bind(accountUserId)
    .first<{ id: string }>();
  if (profile)
    await eraseChats(profile.id, (env as unknown as { CHAT_LOG?: ChatLogNamespace }).CHAT_LOG);
}
/** Idempotent, authenticated account deletion. Hide first; retain cleanup pointers until every private asset is erased. */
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
  await eraseSocialChats(accountUserId);
  await db.prepare("DELETE FROM social_profiles WHERE id=?").bind(profile.id).run();
}
