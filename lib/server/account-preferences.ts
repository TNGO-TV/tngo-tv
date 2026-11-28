import { BrandStudioInputError } from "./brand-studio";
export const defaultNotifications = {
  email: true,
  follow: true,
  reply: true,
  upload: true,
  course: true,
  comment: true,
  hit: true,
  flip: true,
};
const socialNotificationKeys = ["follow", "reply", "comment", "hit", "flip"] as const;
type Stored = { privacy: string; comments: string; notifications: string };
type SocialSettings = { comments?: string; notifications?: Record<string, boolean> };
export async function readAccountPreferences(db: D1Database, userId: string) {
  const stored = await db
    .prepare(
      "SELECT privacy,comments,notifications_json notifications FROM account_preferences WHERE account_user_id=?",
    )
    .bind(userId)
    .first<Stored>();
  const social = await db
    .prepare(
      "SELECT id,privacy,settings_json FROM social_profiles WHERE account_user_id=? AND status<>'deleted'",
    )
    .bind(userId)
    .first<{ id: string; privacy: string; settings_json: string }>();
  const settings = JSON.parse(social?.settings_json ?? "{}") as SocialSettings,
    notifications = {
      ...defaultNotifications,
      ...(stored ? JSON.parse(stored.notifications) : {}),
    };
  for (const key of socialNotificationKeys)
    if (typeof settings.notifications?.[key] === "boolean")
      notifications[key] = settings.notifications[key];
  const blocks = social
    ? await db
        .prepare(
          "SELECT p.id,p.name FROM social_blocks b JOIN social_profiles p ON p.id=b.blocked_id WHERE b.blocker_id=? ORDER BY p.name",
        )
        .bind(social.id)
        .all()
    : { results: [] };
  return {
    privacy: social?.privacy ?? stored?.privacy ?? "public",
    comments: settings.comments ?? stored?.comments ?? "everyone",
    notifications: notifications as Record<string, boolean>,
    blocks: blocks.results ?? [],
  };
}
export async function saveAccountPreferences(
  db: D1Database,
  userId: string,
  input: { privacy?: unknown; notifications?: unknown; comments?: unknown },
) {
  const current = await readAccountPreferences(db, userId),
    legacyFollowers = input.privacy === "followers" && current.privacy === "followers";
  if (
    (!["public", "private"].includes(String(input.privacy)) && !legacyFollowers) ||
    !input.notifications ||
    typeof input.notifications !== "object" ||
    Array.isArray(input.notifications)
  )
    throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
  const comments = input.comments ?? current.comments;
  if (!["everyone", "followers"].includes(String(comments)))
    throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
  const notifications: Record<string, boolean> = {};
  for (const key of Object.keys(defaultNotifications)) {
    const value = (input.notifications as Record<string, unknown>)[key];
    if (value === undefined && ["comment", "hit", "flip"].includes(key)) {
      notifications[key] = current.notifications[key] ?? true;
      continue;
    }
    if (typeof value !== "boolean")
      throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
    notifications[key] = value;
  }
  const at = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        "INSERT INTO account_preferences(account_user_id,privacy,comments,notifications_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(account_user_id) DO UPDATE SET privacy=excluded.privacy,comments=excluded.comments,notifications_json=excluded.notifications_json,updated_at=excluded.updated_at",
      )
      .bind(
        userId,
        input.privacy === "followers" ? "private" : input.privacy,
        comments,
        JSON.stringify(notifications),
        at,
      ),
    db
      .prepare(
        "UPDATE social_profiles SET privacy=?,settings_json=json_set(settings_json,'$.comments',?,'$.notifications.follow',json(?),'$.notifications.reply',json(?),'$.notifications.comment',json(?),'$.notifications.hit',json(?),'$.notifications.flip',json(?)),updated_at=? WHERE account_user_id=? AND status<>'deleted'",
      )
      .bind(
        input.privacy,
        comments,
        ...socialNotificationKeys.map((key) => JSON.stringify(notifications[key])),
        at,
        userId,
      ),
  ]);
}
export async function unblockAccount(db: D1Database, userId: string, target: unknown) {
  if (typeof target !== "string" || !target || target.length > 200)
    throw new BrandStudioInputError("ACCOUNT_INVALID", "Choose an account.");
  await db
    .prepare(
      "DELETE FROM social_blocks WHERE blocker_id=(SELECT id FROM social_profiles WHERE account_user_id=?) AND blocked_id=?",
    )
    .bind(userId, target)
    .run();
}
