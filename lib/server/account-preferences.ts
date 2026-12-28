import { BrandStudioInputError } from "./brand-studio";
import { cursorPage, readPageCursor } from "../domain/page-cursor";

export const defaultNotifications = {
  email: true,
  follow: true,
  reply: true,
  upload: true,
  course: true,
  comment: true,
  hit: true,
  flip: true,
  message: true,
};
const socialNotificationKeys = ["follow", "reply", "comment", "hit", "flip", "message"] as const;
const DEFAULT_BLOCKS_LIMIT = 25;
const MAX_BLOCKS_LIMIT = 50;

type Stored = {
  privacy: string;
  comments: string;
  notifications: string;
  updatedAt: string | null;
};
type SocialSettings = { comments?: string; notifications?: Record<string, boolean> };
type BlockRow = { id: string; name: string };

async function computePreferencesRevision(parts: {
  userId: string;
  miss: boolean;
  prefUpdatedAt: string | null;
  socialUpdatedAt: string | null;
  privacy: string;
  comments: string;
  notifications: Record<string, boolean>;
}): Promise<string> {
  const orderedNotifications: Record<string, boolean> = {};
  for (const key of Object.keys(defaultNotifications).sort()) {
    orderedNotifications[key] = parts.notifications[key] ?? true;
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      JSON.stringify({
        subject: parts.userId,
        miss: parts.miss,
        p: parts.prefUpdatedAt ?? "",
        s: parts.socialUpdatedAt ?? "",
        privacy: parts.privacy,
        comments: parts.comments,
        notifications: orderedNotifications,
      }),
    ),
  );
  return Array.from(new Uint8Array(digest).slice(0, 12), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function readAccountPreferences(
  db: D1Database,
  userId: string,
  options?: { blocksCursor?: string | null; blocksLimit?: number },
) {
  return (await preferenceSnapshot(db, userId, options)).preferences;
}

export async function preferenceSnapshot(
  db: D1Database,
  userId: string,
  options?: { blocksCursor?: string | null; blocksLimit?: number },
) {
  const stored = await db
    .prepare(
      "SELECT privacy,comments,notifications_json notifications,updated_at updatedAt FROM account_preferences WHERE account_user_id=?",
    )
    .bind(userId)
    .first<Stored>();
  const social = await db
    .prepare(
      "SELECT id,privacy,settings_json,updated_at FROM social_profiles WHERE account_user_id=? AND status<>'deleted'",
    )
    .bind(userId)
    .first<{ id: string; privacy: string; settings_json: string; updated_at: string | null }>();
  const settings = JSON.parse(social?.settings_json ?? "{}") as SocialSettings;
  const notifications: Record<string, boolean> = {
    ...defaultNotifications,
    ...(stored ? JSON.parse(stored.notifications) : {}),
  };
  for (const key of socialNotificationKeys)
    if (typeof settings.notifications?.[key] === "boolean")
      notifications[key] = settings.notifications[key];

  const blocksLimit =
    options?.blocksLimit !== undefined && Number.isSafeInteger(options.blocksLimit)
      ? Math.max(1, Math.min(MAX_BLOCKS_LIMIT, options.blocksLimit))
      : DEFAULT_BLOCKS_LIMIT;
  const scopeKey = `blocks:${userId}`;
  const after = readPageCursor(options?.blocksCursor, scopeKey, () => {
    throw new BrandStudioInputError("INVALID_CURSOR", "Reload your blocked accounts.", 400);
  });

  let blocks: BlockRow[] = [];
  let blocksNextCursor: string | null = null;
  let blocksTotal = 0;
  if (social) {
    const [blockRows, totalRow] = await Promise.all([
      db
        .prepare(
          `SELECT p.id, p.name
           FROM social_blocks b
           JOIN social_profiles p ON p.id = b.blocked_id
           WHERE b.blocker_id = ?
             AND (? IS NULL OR p.name > ? OR (p.name = ? AND p.id > ?))
           ORDER BY p.name ASC, p.id ASC
           LIMIT ?`,
        )
        .bind(
          social.id,
          after?.[0] ?? null,
          after?.[0] ?? null,
          after?.[0] ?? null,
          after?.[1] ?? null,
          blocksLimit + 1,
        )
        .all<BlockRow>(),
      db
        .prepare("SELECT COUNT(*) AS total FROM social_blocks WHERE blocker_id = ?")
        .bind(social.id)
        .first<{ total: number }>(),
    ]);
    const page = cursorPage(blockRows.results ?? [], blocksLimit, scopeKey, (row) => [
      row.name,
      row.id,
    ]);
    blocks = page;
    blocksNextCursor = page.nextCursor;
    blocksTotal = Number(totalRow?.total ?? page.length);
  }

  const privacy = social?.privacy ?? stored?.privacy ?? "public";
  const comments = settings.comments ?? stored?.comments ?? "everyone";
  const revision = await computePreferencesRevision({
    userId,
    miss: settings.notifications?.miss ?? true,
    prefUpdatedAt: stored?.updatedAt ?? null,
    socialUpdatedAt: social?.updated_at ?? null,
    privacy,
    comments,
    notifications,
  });

  return {
    preferences: {
      privacy,
      comments,
      notifications,
      blocks,
      blocksNextCursor,
      blocksTotal,
      revision,
    },
    stored,
    social,
  };
}

export async function saveAccountPreferences(
  db: D1Database,
  userId: string,
  input: {
    privacy?: unknown;
    notifications?: unknown;
    comments?: unknown;
    expectedRevision?: unknown;
    confirmBroadenVisibility?: unknown;
  },
) {
  const {
    preferences: current,
    stored,
    social,
  } = await preferenceSnapshot(db, userId, {
    blocksLimit: 1,
  });
  if (input.expectedRevision !== undefined) {
    if (typeof input.expectedRevision !== "string" || input.expectedRevision !== current.revision) {
      throw new BrandStudioInputError(
        "PREFERENCES_CONFLICT",
        "Your settings changed in another session. Reload to review before saving.",
        409,
      );
    }
  }

  const privacyProvided = input.privacy !== undefined;
  const nextPrivacy = privacyProvided ? String(input.privacy) : current.privacy;
  const legacyFollowers = nextPrivacy === "followers" && current.privacy === "followers";
  if (!["public", "private"].includes(nextPrivacy) && !legacyFollowers) {
    throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
  }

  // Broadening from private/followers to public requires explicit fresh confirmation.
  const broadening = privacyProvided && current.privacy !== "public" && nextPrivacy === "public";
  if (
    broadening &&
    (input.expectedRevision === undefined || input.confirmBroadenVisibility !== true)
  ) {
    throw new BrandStudioInputError(
      "VISIBILITY_CONFIRMATION_REQUIRED",
      "Confirm that you want to make your profile public before saving.",
      409,
    );
  }

  const comments = input.comments !== undefined ? String(input.comments) : current.comments;
  if (!["everyone", "followers"].includes(comments)) {
    throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
  }

  const notifications: Record<string, boolean> = { ...current.notifications };
  if (input.notifications !== undefined) {
    if (
      !input.notifications ||
      typeof input.notifications !== "object" ||
      Array.isArray(input.notifications)
    ) {
      throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
    }
    const rawNotifications = input.notifications as Record<string, unknown>;
    for (const key of Object.keys(defaultNotifications)) {
      const value = rawNotifications[key];
      if (value === undefined) continue;
      if (typeof value !== "boolean") {
        throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
      }
      if (value && notifications[key] === false && input.expectedRevision === undefined)
        throw new BrandStudioInputError(
          "PREFERENCES_CONFLICT",
          "Review your current settings.",
          409,
        );
      notifications[key] = value;
    }
  } else if (!privacyProvided && input.comments === undefined) {
    throw new BrandStudioInputError("PREFERENCES_INVALID", "Check your preferences.");
  }

  const at = new Date().toISOString();
  const [written] = await db.batch([
    db
      .prepare(
        `INSERT INTO account_preferences(account_user_id,privacy,comments,notifications_json,updated_at)
         SELECT ?,?,?,?,?
         WHERE (SELECT json_array(privacy,comments,notifications_json,updated_at)
                FROM account_preferences WHERE account_user_id=?) IS ?
           AND (SELECT json_array(id,privacy,settings_json,updated_at)
                FROM social_profiles WHERE account_user_id=? AND status<>'deleted') IS ?
         ON CONFLICT(account_user_id) DO UPDATE SET privacy=excluded.privacy,comments=excluded.comments,notifications_json=excluded.notifications_json,updated_at=excluded.updated_at`,
      )
      .bind(
        userId,
        nextPrivacy === "followers" ? "private" : nextPrivacy,
        comments,
        JSON.stringify(notifications),
        at,
        userId,
        stored
          ? JSON.stringify([
              stored.privacy,
              stored.comments,
              stored.notifications,
              stored.updatedAt,
            ])
          : null,
        userId,
        social
          ? JSON.stringify([social.id, social.privacy, social.settings_json, social.updated_at])
          : null,
      ),
    db
      .prepare(
        "UPDATE social_profiles SET privacy=?,settings_json=json_set(settings_json,'$.comments',?,'$.notifications.follow',json(?),'$.notifications.reply',json(?),'$.notifications.comment',json(?),'$.notifications.hit',json(?),'$.notifications.flip',json(?),'$.notifications.message',json(?)),updated_at=? WHERE changes()>0 AND account_user_id=? AND status<>'deleted'",
      )
      .bind(
        nextPrivacy,
        comments,
        ...socialNotificationKeys.map((key) => JSON.stringify(notifications[key])),
        at,
        userId,
      ),
  ]);
  if (!written.meta.changes)
    throw new BrandStudioInputError("PREFERENCES_CONFLICT", "Review your current settings.", 409);
  const updated = await readAccountPreferences(db, userId, { blocksLimit: 1 });
  return {
    privacy: updated.privacy,
    comments: updated.comments,
    notifications: updated.notifications,
    revision: updated.revision,
  };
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
