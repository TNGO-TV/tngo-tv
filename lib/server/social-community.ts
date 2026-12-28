import { preferenceSnapshot } from "./account-preferences";
import { readPageCursor, cursorPage } from "../domain/page-cursor";
import { alertPlatforms } from "./alerts";
import { logError } from "./log";
import { socialDeletionConfigured } from "./social-account-deletion";
import { getD1 } from "../../db";
import { COMMUNITY_INTERESTS } from "../domain/community-profile";
import { opaqueId, REPORT_REASONS, SocialError, textValue } from "../domain/social";
import {
  currentSocialProfile,
  getSocialFlare,
  id,
  notify,
  now,
  socialLimit,
  visibleProfile,
} from "./social";
import { boundedBody, socialJson, socialReply } from "./social-http";
import {
  createStory,
  describeSocialStory,
  listSocialStories,
  ownStory,
  playSocialStory,
  publishStory,
  reconcileStory,
  storySource,
  visibleSocialStory,
} from "./social-stories";
import { wroteRow } from "./d1-changes";
import { listBrandStories } from "./brand-social";
import { exportSocialData, streamSocialExportJson, jsonStreamResponse } from "./account-export";

async function commentTarget(viewer: string, type: string, target: string) {
  if (type === "flare") return (await getSocialFlare(viewer, target)).profile_id;
  if (type === "story") return (await visibleSocialStory(viewer, target)).profile_id;
  throw new SocialError("INVALID_TARGET");
}
export async function listSocialComments(
  viewer: string,
  type: string,
  target: string,
  cursor?: string | null,
) {
  await commentTarget(viewer, type, target);
  const column = type === "flare" ? "flare_id" : "story_id";
  const scope = `comments:${viewer}:${type}:${target}`;
  const after = readPageCursor(cursor, scope, () => {
    throw new SocialError("INVALID_CURSOR", 400);
  });
  const result = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT c.id,c.profile_id,c.parent_id,c.status,c.created_at,p.name,
 CASE WHEN c.status='active' THEN c.body ELSE '' END body,
 (SELECT count(*) FROM social_comment_reactions WHERE comment_id=c.id AND kind='hit') hit,
 (SELECT count(*) FROM social_comment_reactions WHERE comment_id=c.id AND kind='miss') miss,
 (SELECT kind FROM social_comment_reactions WHERE comment_id=c.id AND profile_id=(SELECT id FROM viewer)) mine
 FROM social_comments c JOIN social_profiles p ON p.id=c.profile_id WHERE c.${column}=? AND ${visibleProfile} AND (? IS NULL OR c.created_at>? OR (c.created_at=? AND c.id>?)) ORDER BY c.created_at,c.id LIMIT 101`,
    )
    .bind(
      viewer,
      target,
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[1] ?? null,
    )
    .all<{ id: string; created_at: string }>();
  return cursorPage(result.results ?? [], 100, scope, (row) => [row.created_at, row.id]);
}
export async function getSocialComment(viewer: string, commentId: string) {
  const c = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT c.id,c.profile_id,c.flare_id,c.story_id,c.parent_id FROM social_comments c JOIN social_profiles p ON p.id=c.profile_id WHERE c.id=? AND c.status='active' AND ${visibleProfile}`,
    )
    .bind(viewer, commentId)
    .first<{
      id: string;
      profile_id: string;
      flare_id: string | null;
      story_id: string | null;
      parent_id: string | null;
    }>();
  if (!c) throw new SocialError("NOT_FOUND", 404);
  await commentTarget(viewer, c.flare_id ? "flare" : "story", c.flare_id ?? c.story_id!);
  return c;
}
export async function addSocialComment(viewer: string, input: Record<string, unknown>) {
  const type = String(input.targetType),
    target = opaqueId(input.targetId),
    owner = await commentTarget(viewer, type, target),
    body = textValue(input.body, 2000, true),
    parent = input.parentId ? opaqueId(input.parentId) : null,
    db = getD1();
  const preferences = await db
    .prepare("SELECT settings_json FROM social_profiles WHERE id=?")
    .bind(owner)
    .first<{ settings_json: string }>();
  const settings = JSON.parse(preferences?.settings_json ?? "{}");
  if (owner !== viewer && settings.comments === "followers") {
    const followed = await db
      .prepare("SELECT 1 FROM social_follows WHERE follower_id=? AND following_id=?")
      .bind(viewer, owner)
      .first();
    if (!followed) throw new SocialError("FOLLOW_REQUIRED", 403);
  }
  let parentOwner = "";
  if (parent) {
    const c = await getSocialComment(viewer, parent);
    if ((type === "flare" ? c.flare_id : c.story_id) !== target)
      throw new SocialError("INVALID_THREAD");
    parentOwner = c.profile_id;
    const depth = await db
      .prepare(
        "WITH RECURSIVE ancestors(id,parent_id,depth) AS (SELECT id,parent_id,1 FROM social_comments WHERE id=? UNION ALL SELECT c.id,c.parent_id,a.depth+1 FROM social_comments c JOIN ancestors a ON a.parent_id=c.id WHERE a.depth<9) SELECT max(depth) n FROM ancestors",
      )
      .bind(parent)
      .first<{ n: number }>();
    if (Number(depth?.n) >= 8) throw new SocialError("THREAD_DEPTH_LIMIT");
  }
  await socialLimit(viewer, "comment", 30, 600);
  const commentId = id(),
    at = now();
  await db
    .prepare(
      "INSERT INTO social_comments(id,profile_id,flare_id,story_id,parent_id,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .bind(
      commentId,
      viewer,
      type === "flare" ? target : null,
      type === "story" ? target : null,
      parent,
      body,
      at,
      at,
    )
    .run();
  await notify(owner, viewer, "comment", target, type);
  if (parentOwner && parentOwner !== owner)
    await notify(parentOwner, viewer, "reply", target, type);
  return { id: commentId };
}
export async function communityReport(viewer: string, input: Record<string, unknown>) {
  const type = String(input.targetType),
    target = opaqueId(input.targetId);
  let owner = "";
  if (type === "story") owner = (await visibleSocialStory(viewer, target)).profile_id;
  else if (type === "comment") owner = (await getSocialComment(viewer, target)).profile_id;
  else throw new SocialError("INVALID_TARGET");
  if (!(REPORT_REASONS as readonly string[]).includes(String(input.reason)))
    throw new SocialError("INVALID_REASON");
  await socialLimit(viewer, "report", 12, 3600);
  const reportId = id();
  await getD1()
    .prepare(
      "INSERT INTO social_reports(id,reporter_id,target_type,target_id,target_profile_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .bind(
      reportId,
      viewer,
      type,
      target,
      owner,
      String(input.reason),
      textValue(input.details, 2000),
      now(),
    )
    .run();
  return { id: reportId, status: "Reported" };
}
export async function saveSocialSettings(viewer: string, input: Record<string, unknown>) {
  const versioned = input.expectedRevision !== undefined;
  const n = versioned && input.notifications === undefined ? {} : input.notifications;
  if (!n || typeof n !== "object" || Array.isArray(n)) throw new SocialError("INVALID_SETTINGS");
  const db = getD1();
  const existing = await db
    .prepare(
      "SELECT privacy,settings_json,account_user_id,updated_at FROM social_profiles WHERE id=? AND status<>'deleted'",
    )
    .bind(viewer)
    .first<{
      privacy: string;
      settings_json: string;
      account_user_id: string | null;
      updated_at: string;
    }>();
  if (!existing) throw new SocialError("INVALID_SETTINGS");
  const snapshot =
    input.expectedRevision !== undefined && existing.account_user_id
      ? await preferenceSnapshot(db, existing.account_user_id, { blocksLimit: 1 })
      : null;
  if (
    input.expectedRevision !== undefined &&
    (!snapshot ||
      snapshot.preferences.revision !== input.expectedRevision ||
      snapshot.social?.id !== viewer ||
      snapshot.social.settings_json !== existing.settings_json ||
      snapshot.social.privacy !== existing.privacy)
  )
    throw new SocialError("PREFERENCES_CONFLICT", 409);
  const privacy =
    snapshot && input.privacy === undefined ? snapshot.preferences.privacy : input.privacy;
  const comments =
    snapshot && input.comments === undefined ? snapshot.preferences.comments : input.comments;
  const rank = ["private", "followers", "public"];
  if (
    typeof privacy !== "string" ||
    !rank.includes(privacy) ||
    (comments !== "everyone" && comments !== "followers")
  )
    throw new SocialError("INVALID_SETTINGS");
  if (
    rank.indexOf(privacy) > rank.indexOf(existing.privacy) &&
    (!snapshot || input.confirmBroadenVisibility !== true)
  )
    throw new SocialError("VISIBILITY_CONFIRMATION_REQUIRED", 409);
  const previousSettings = existing?.settings_json
    ? (JSON.parse(existing.settings_json) as { notifications?: Record<string, unknown> })
    : {};
  const previousNotifications =
    previousSettings.notifications && typeof previousSettings.notifications === "object"
      ? previousSettings.notifications
      : {};
  const notifications: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(previousNotifications)) {
    if (typeof value === "boolean") notifications[key] = value;
  }
  for (const kind of ["follow", "hit", "miss", "flip", "comment", "reply"]) {
    const value = (n as Record<string, unknown>)[kind];
    if (snapshot && value === undefined) continue;
    if (typeof value !== "boolean") throw new SocialError("INVALID_SETTINGS");
    notifications[kind] = value;
  }
  // Pages opened before chat had alerts omit `message`: preserve any prior explicit opt-out.
  if (snapshot && "message" in n && typeof n.message !== "boolean")
    throw new SocialError("INVALID_SETTINGS");
  if (typeof (n as Record<string, unknown>).message === "boolean")
    notifications.message = (n as { message: boolean }).message;
  if (
    !snapshot &&
    Object.entries(notifications).some(
      ([k, enabled]) => enabled && previousNotifications[k] === false,
    )
  )
    throw new SocialError("PREFERENCES_CONFLICT", 409);
  const at = now();
  const serialized = JSON.stringify({ ...previousSettings, comments, notifications });
  const result = await db
    .prepare(
      `UPDATE social_profiles SET privacy=?,settings_json=?,updated_at=?
       WHERE id=? AND status<>'deleted' AND account_user_id IS ? AND privacy=?
         AND settings_json=? AND updated_at IS ?
         ${snapshot ? `AND (SELECT json_array(privacy,comments,notifications_json,updated_at) FROM account_preferences WHERE account_user_id=?) IS ?` : ""}`,
    )
    .bind(
      privacy,
      serialized,
      at,
      viewer,
      existing.account_user_id,
      existing.privacy,
      existing.settings_json,
      existing.updated_at,
      ...(snapshot
        ? [
            existing.account_user_id,
            snapshot.stored
              ? JSON.stringify([
                  snapshot.stored.privacy,
                  snapshot.stored.comments,
                  snapshot.stored.notifications,
                  snapshot.stored.updatedAt,
                ])
              : null,
          ]
        : []),
    )
    .run();
  if (!result.meta.changes) throw new SocialError("PREFERENCES_CONFLICT", 409);
  if (snapshot && existing.account_user_id) {
    const saved = await preferenceSnapshot(db, existing.account_user_id, { blocksLimit: 1 });
    if (
      saved.social?.id !== viewer ||
      saved.social.updated_at !== at ||
      saved.social.privacy !== privacy ||
      saved.social.settings_json !== serialized ||
      JSON.stringify(saved.stored) !== JSON.stringify(snapshot.stored)
    )
      throw new SocialError("PREFERENCES_CONFLICT", 409);
    return { ok: true, revision: saved.preferences.revision };
  }
  return { ok: true };
}
export async function socialExport(viewer: string) {
  return exportSocialData(getD1(), viewer);
}
export async function handleSocialCommunity(request: Request, path: string[]) {
  const [area, target, operation] = path,
    write = request.method !== "GET",
    url = new URL(request.url);
  if (area === "story-source" && target) {
    try {
      return await storySource(request, opaqueId(target));
    } catch (e) {
      return socialReply(
        async () => {
          throw e;
        },
        200,
        request,
      );
    }
  }
  if (area === "export" && !write) {
    try {
      const viewer = await currentSocialProfile(request);
      return jsonStreamResponse(streamSocialExportJson(getD1(), viewer.id), {
        "content-disposition": 'attachment; filename="tngo-social-data.json"',
      });
    } catch (e) {
      return socialReply(
        async () => {
          throw e;
        },
        200,
        request,
      );
    }
  }
  return socialReply(
    async () => {
      const viewer = await currentSocialProfile(request),
        db = getD1();
      if (area === "stories") {
        if (!write && !target) {
          const mode = url.searchParams.get("mode") ?? "discover";
          return {
            stories: await listSocialStories(viewer.id, mode),
            // Official short-form clips from verified channels sit after members' Stories.
            brandStories:
              mode === "discover"
                ? await listBrandStories().catch((error) => {
                    logError("social.stories.brand", error, { request });
                    return [];
                  })
                : [],
          };
        }
        if (write && target && operation === "status")
          return reconcileStory(viewer.id, opaqueId(target));
        if (!write && target && operation === "views") {
          await ownStory(viewer.id, opaqueId(target));
          const before = url.searchParams.get("before") ?? "",
            beforeId = url.searchParams.get("beforeId") ?? "";
          const rows = await db
            .prepare(
              `WITH viewer AS(SELECT ? id) SELECT p.id,p.name,v.created_at FROM social_story_views v JOIN social_profiles p ON p.id=v.profile_id WHERE v.story_id=? AND ${visibleProfile}
      AND (?='' OR v.created_at<? OR (v.created_at=? AND p.id<?)) ORDER BY v.created_at DESC,p.id DESC LIMIT 200`,
            )
            .bind(viewer.id, target, before, before, before, beforeId)
            .all<{ id: string; name: string; created_at: string }>();
          const views = rows.results ?? [],
            last = views.at(-1);
          return {
            views,
            next:
              views.length === 200 && last ? { before: last.created_at, beforeId: last.id } : null,
          };
        }
        if (!write && target)
          return { story: await describeSocialStory(viewer.id, opaqueId(target)) };
        if (write && target && operation === "play")
          return { story: await playSocialStory(viewer.id, opaqueId(target)) };
        if (write && !target)
          return createStory(
            viewer.id,
            await boundedBody(request, 20 * 1024 * 1024),
            url.origin,
            request.headers.get("idempotency-key") ?? undefined,
          );
        if (write && target && operation === "publish")
          return publishStory(viewer.id, opaqueId(target), await socialJson(request));
        if (write && target && operation === "reaction") {
          const story = await visibleSocialStory(viewer.id, opaqueId(target));
          await socialLimit(viewer.id, "reaction", 120);
          const input = await socialJson(request),
            kind = String(input.action);
          if (!["hit", "miss", "flip", "bunker"].includes(kind))
            throw new SocialError("INVALID_REACTION");
          const stmts = [];
          if (input.on === true) {
            if (kind === "hit" || kind === "miss")
              stmts.push(
                db
                  .prepare(
                    "DELETE FROM social_story_reactions WHERE story_id=? AND profile_id=? AND kind=?",
                  )
                  .bind(target, viewer.id, kind === "hit" ? "miss" : "hit"),
              );
            stmts.push(
              db
                .prepare(
                  "INSERT INTO social_story_reactions(story_id,profile_id,kind,created_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
                )
                .bind(target, viewer.id, kind, now()),
            );
          } else
            stmts.push(
              db
                .prepare(
                  "DELETE FROM social_story_reactions WHERE story_id=? AND profile_id=? AND kind=?",
                )
                .bind(target, viewer.id, kind),
            );
          const results = await db.batch(stmts);
          if (input.on === true && kind !== "bunker" && wroteRow(results[results.length - 1]))
            await notify(story.profile_id, viewer.id, kind, target, "story");
          return { ok: true };
        }
      }
      if (area === "comments") {
        if (!write && target) {
          const comments = await listSocialComments(
            viewer.id,
            url.searchParams.get("type") ?? "flare",
            opaqueId(target),
            url.searchParams.get("cursor"),
          );
          return { comments, nextCursor: comments.nextCursor };
        }
        if (write && !target) return addSocialComment(viewer.id, await socialJson(request));
        if (write && target && operation === "delete") {
          const result = await db
            .prepare(
              "UPDATE social_comments SET status='deleted',body='',updated_at=? WHERE id=? AND profile_id=? AND status='active'",
            )
            .bind(now(), opaqueId(target), viewer.id)
            .run();
          if (!result.meta.changes) throw new SocialError("NOT_FOUND", 404);
          return { ok: true };
        }
        if (write && target && operation === "reaction") {
          await getSocialComment(viewer.id, opaqueId(target));
          await socialLimit(viewer.id, "reaction", 120);
          const input = await socialJson(request),
            kind = String(input.action);
          if (!["hit", "miss"].includes(kind)) throw new SocialError("INVALID_REACTION");
          if (input.on === true)
            await db
              .prepare(
                "INSERT INTO social_comment_reactions(comment_id,profile_id,kind,created_at) VALUES(?,?,?,?) ON CONFLICT(comment_id,profile_id) DO UPDATE SET kind=excluded.kind,created_at=excluded.created_at",
              )
              .bind(target, viewer.id, kind, now())
              .run();
          else
            await db
              .prepare("DELETE FROM social_comment_reactions WHERE comment_id=? AND profile_id=?")
              .bind(target, viewer.id)
              .run();
          return { ok: true };
        }
      }
      if (area === "notifications") {
        if (!write) {
          const kind = url.searchParams.get("kind") ?? "",
            before = url.searchParams.get("before") ?? "",
            beforeId = url.searchParams.get("beforeId") ?? "";
          const result = await db
            .prepare(
              `WITH viewer AS(SELECT ? id) SELECT n.id,n.actor_id,n.kind,n.target_id,n.target_type,n.read_at,n.created_at,p.name FROM social_notifications n JOIN social_profiles p ON p.id=n.actor_id WHERE n.profile_id=(SELECT id FROM viewer) AND (?='' OR n.kind=? OR (?='comment' AND n.kind='reply')) AND ${visibleProfile} AND (?='' OR n.created_at<? OR (n.created_at=? AND n.id<?)) ORDER BY n.created_at DESC,n.id DESC LIMIT 100`,
            )
            .bind(viewer.id, kind, kind, kind, before, before, before, beforeId)
            .all<{ id: string; created_at: string }>();
          const notifications = result.results ?? [],
            last = notifications.at(-1);
          return {
            notifications,
            next:
              notifications.length === 100 && last
                ? { before: last.created_at, beforeId: last.id }
                : null,
          };
        }
        const input = await socialJson(request);
        if (input.id)
          await db
            .prepare("UPDATE social_notifications SET read_at=? WHERE id=? AND profile_id=?")
            .bind(now(), opaqueId(input.id), viewer.id)
            .run();
        else
          await db
            .prepare(
              "UPDATE social_notifications SET read_at=? WHERE profile_id=? AND read_at IS NULL",
            )
            .bind(now(), viewer.id)
            .run();
        return { ok: true };
      }
      if (area === "settings") {
        if (write) return saveSocialSettings(viewer.id, await socialJson(request));
        const owner = await db
          .prepare("SELECT account_user_id FROM social_profiles WHERE id=? AND status='active'")
          .bind(viewer.id)
          .first<{ account_user_id: string }>();
        if (!owner?.account_user_id) throw new SocialError("ACCOUNT_UNAVAILABLE", 403);
        const snapshot = await preferenceSnapshot(db, owner.account_user_id, { blocksLimit: 1 });
        if (snapshot.social?.id !== viewer.id) throw new SocialError("ACCOUNT_UNAVAILABLE", 403);
        const blocks = await db
          .prepare(
            "SELECT p.id,p.name FROM social_blocks b JOIN social_profiles p ON p.id=b.blocked_id WHERE b.blocker_id=? ORDER BY p.name",
          )
          .bind(viewer.id)
          .all();
        return {
          deletionReady: socialDeletionConfigured(),
          phoneAlerts: Object.values(alertPlatforms()).some(Boolean),
          privacy: snapshot.preferences.privacy,
          revision: snapshot.preferences.revision,
          settings: JSON.parse(snapshot.social.settings_json),
          blocks: blocks.results ?? [],
        };
      }
      if (area === "onboarding") {
        if (write) {
          const input = await socialJson(request),
            interests = input.interests,
            allowed = new Set<string>(COMMUNITY_INTERESTS.map((i) => i.id));
          if (
            !Array.isArray(interests) ||
            interests.length > 5 ||
            interests.some((i) => typeof i !== "string" || !allowed.has(i)) ||
            new Set(interests).size !== interests.length
          )
            throw new SocialError("INVALID_INTERESTS");
          await db
            .prepare(
              "UPDATE social_profiles SET interests_json=?,onboarded=?,updated_at=? WHERE id=?",
            )
            .bind(JSON.stringify(interests), input.done === true ? 1 : 0, now(), viewer.id)
            .run();
          return { ok: true };
        }
        const profiles = await db
          .prepare(
            `WITH viewer AS(SELECT ? id) SELECT p.id,p.name,p.type,p.verified,EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id) following FROM social_profiles p WHERE ${visibleProfile} AND p.id<>(SELECT id FROM viewer) ORDER BY EXISTS(SELECT 1 FROM json_each(p.interests_json) a JOIN json_each(?) b ON a.value=b.value) DESC,p.name,p.id LIMIT 24`,
          )
          .bind(viewer.id, viewer.interests_json)
          .all();
        return {
          interests: COMMUNITY_INTERESTS,
          selected: JSON.parse(viewer.interests_json),
          profiles: profiles.results ?? [],
        };
      }
      throw new SocialError("NOT_FOUND", 404);
    },
    200,
    request,
  );
}
