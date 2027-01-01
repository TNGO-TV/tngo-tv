import { getD1 } from "../../db";
import { wroteRow } from "./d1-changes";
import { sendAlert } from "./alerts";
import { getCustomerContext } from "./customer-context";
import { actorEmail, actorUserId, requireSameOrigin } from "./request";
import type { CustomerUser } from "../auth/customer";
import {
  flareInput,
  opaqueId,
  REPORT_REASONS,
  SocialError,
  textValue,
  type SocialFlare,
  type SocialImage,
  type SocialProfile,
} from "../domain/social";
export { SocialError };
export const now = () => new Date().toISOString();
export const id = () => crypto.randomUUID();
/** Local development and the local page checker sign in with the trusted-ingress identity headers;
 * only on a loopback host and only when no Trigger session context exists. */
function localUser(request: Request): CustomerUser | null {
  if (getCustomerContext() || !["localhost", "127.0.0.1"].includes(new URL(request.url).hostname))
    return null;
  const accountUserId = actorUserId(),
    email = actorEmail();
  return accountUserId && email
    ? { accountUserId, email, displayName: email, fullName: null, provider: "trigger" }
    : null;
}
export function socialUser(request: Request) {
  const user = getCustomerContext()?.user ?? localUser(request);
  if (!user) throw new SocialError("SIGN_IN_REQUIRED", 401);
  if (!["GET", "HEAD"].includes(request.method) && requireSameOrigin(request))
    throw new SocialError("ORIGIN_FORBIDDEN", 403);
  return user;
}
export async function currentSocialProfile(request: Request) {
  const user = socialUser(request);
  const p = await getD1()
    .prepare("SELECT * FROM social_profiles WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<SocialProfile>();
  if (!p) throw new SocialError("PROFILE_REQUIRED", 409);
  if (p.status !== "active") throw new SocialError("ACCOUNT_UNAVAILABLE", 403);
  return p;
}
export async function socialLimit(profile: string, action: string, max = 60, seconds = 3600) {
  const window = Math.floor(Date.now() / 1000 / seconds);
  const row = await getD1()
    .prepare(
      `INSERT INTO social_rate_limits(profile_id,action,window,count) VALUES(?,?,?,1)
 ON CONFLICT(profile_id,action) DO UPDATE SET window=excluded.window,count=CASE WHEN social_rate_limits.window=excluded.window THEN social_rate_limits.count+1 ELSE 1 END
 WHERE social_rate_limits.window<>excluded.window OR social_rate_limits.count<? RETURNING count`,
    )
    .bind(profile, action, window, max)
    .first();
  if (!row) throw new SocialError("RATE_LIMITED", 429);
}
export const visibleProfile = `p.status='active' AND (p.id=(SELECT id FROM viewer) OR p.privacy='public' OR (p.privacy='followers' AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id)))
 AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=p.id AND b.blocked_id=(SELECT id FROM viewer)) OR (b.blocked_id=p.id AND b.blocker_id=(SELECT id FROM viewer)))`;
export const visibleFlare = `${visibleProfile} AND f.status='published' AND (f.visibility='public' OR f.profile_id=(SELECT id FROM viewer) OR EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=f.profile_id))`;
export async function socialProfile(viewer: string, target: string) {
  const p = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT p.id,p.name,p.bio,p.type,p.verified,p.channel_id,p.privacy,p.status,p.onboarded,p.interests_json,c.slug channel_slug,
 EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id) following,
 (EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id)
  AND EXISTS(SELECT 1 FROM social_follows WHERE following_id=(SELECT id FROM viewer) AND follower_id=p.id)) mutual,
 (SELECT COUNT(*) FROM social_follows WHERE following_id=p.id) followers_count,
 (SELECT COUNT(*) FROM social_follows WHERE follower_id=p.id) following_count,
 (SELECT COUNT(*) FROM social_flares WHERE profile_id=p.id AND status='published') flares_count
 FROM social_profiles p LEFT JOIN channels c ON c.id=p.channel_id AND c.organization_id='org_tngo'
 WHERE p.id=? AND ${visibleProfile}`,
    )
    .bind(viewer, target)
    .first<
      SocialProfile & {
        following: number;
      }
    >();
  if (!p) throw new SocialError("NOT_FOUND", 404);
  return p;
}
export async function saveSocialProfile(request: Request, input: Record<string, unknown>) {
  const user = socialUser(request),
    name = textValue(input.name, 80, true),
    bio = textValue(input.bio, 500),
    db = getD1();
  const old = await db
    .prepare("SELECT id,status FROM social_profiles WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{
      id: string;
      status: string;
    }>();
  if (old && old.status !== "active") throw new SocialError("ACCOUNT_UNAVAILABLE", 403);
  // Public role and verification are server-assigned from an existing channel membership, never client claims.
  let type = "viewer",
    channelId: string | null = null,
    verified = 0;
  if (input.channelId) {
    const channel = await db
      .prepare(
        `SELECT c.id,c.channel_type,c.verification_status FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 WHERE c.organization_id='org_tngo' AND c.id=? AND m.account_user_id=? AND m.status='active' AND m.role IN ('brand_admin','brand_editor')`,
      )
      .bind(opaqueId(input.channelId), user.accountUserId)
      .first<{
        id: string;
        channel_type: string;
        verification_status: string;
      }>();
    if (!channel) throw new SocialError("CHANNEL_ACCESS_REQUIRED", 403);
    channelId = channel.id;
    type =
      channel.channel_type === "creator"
        ? "creator"
        : channel.channel_type === "instructor"
          ? "instructor"
          : "brand";
    verified = channel.verification_status === "verified" ? 1 : 0;
  }
  const at = now();
  await db
    .prepare(
      `INSERT INTO social_profiles(id,account_user_id,name,bio,type,channel_id,verified,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
 ON CONFLICT(account_user_id) DO UPDATE SET name=excluded.name,bio=excluded.bio,type=CASE WHEN excluded.channel_id IS NOT NULL THEN excluded.type ELSE social_profiles.type END,channel_id=COALESCE(excluded.channel_id,social_profiles.channel_id),verified=CASE WHEN excluded.channel_id IS NOT NULL THEN excluded.verified ELSE social_profiles.verified END,updated_at=excluded.updated_at`,
    )
    .bind(old?.id ?? id(), user.accountUserId, name, bio, type, channelId, verified, at, at)
    .run();
  return currentSocialProfile(request);
}
export async function discoverProfiles(viewer: string, query = "", type = "", mode = "discover") {
  const q = query.slice(0, 100);
  const result = await getD1()
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT p.id,p.name,p.bio,p.type,p.verified,p.channel_id,
 EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id) following
 FROM social_profiles p WHERE ${visibleProfile} AND p.id<>(SELECT id FROM viewer) AND (?='' OR p.name LIKE ? ESCAPE '\\') AND (?='' OR p.type=?)
 AND (?='discover' OR (?='following' AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=p.id)) OR (?='followers' AND EXISTS(SELECT 1 FROM social_follows WHERE following_id=(SELECT id FROM viewer) AND follower_id=p.id))) ORDER BY p.name,p.id LIMIT 48`,
    )
    .bind(viewer, q, "%" + q.replace(/[\\%_]/g, "\\$&") + "%", type, type, mode, mode, mode)
    .all();
  return result.results ?? [];
}
export async function notify(
  profile: string,
  actor: string,
  kind: string,
  target: string,
  targetType = "flare",
) {
  if (profile === actor) return;
  const preference = await getD1()
    .prepare("SELECT settings_json FROM social_profiles WHERE id=?")
    .bind(profile)
    .first<{ settings_json: string }>();
  if (JSON.parse(preference?.settings_json ?? "{}").notifications?.[kind] === false) return;
  await getD1()
    .prepare(
      "INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,target_type,created_at) VALUES(?,?,?,?,?,?,?)",
    )
    .bind(id(), profile, actor, kind, target, targetType, now())
    .run();
  sendAlert(profile, kind);
}
export async function followProfile(viewer: string, target: string, follow: boolean) {
  await socialProfile(viewer, target);
  if (viewer === target) throw new SocialError("INVALID_TARGET");
  await socialLimit(viewer, "follow");
  if (follow) {
    const result = await getD1()
      .prepare(
        "INSERT INTO social_follows(follower_id,following_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING",
      )
      .bind(viewer, target, now())
      .run();
    if (result.meta.changes) await notify(target, viewer, "follow", viewer);
  } else
    await getD1()
      .prepare("DELETE FROM social_follows WHERE follower_id=? AND following_id=?")
      .bind(viewer, target)
      .run();
}
export async function blockProfile(viewer: string, target: string, block: boolean) {
  if (viewer === target) throw new SocialError("INVALID_TARGET");
  const db = getD1();
  if (!block) {
    await db
      .prepare("DELETE FROM social_blocks WHERE blocker_id=? AND blocked_id=?")
      .bind(viewer, target)
      .run();
    return;
  }
  const targetProfile = await db
    .prepare("SELECT id FROM social_profiles WHERE id=? AND status='active'")
    .bind(target)
    .first();
  if (!targetProfile) throw new SocialError("NOT_FOUND", 404);
  await db.batch([
    db
      .prepare(
        "INSERT INTO social_blocks(blocker_id,blocked_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING",
      )
      .bind(viewer, target, now()),
    db
      .prepare(
        "DELETE FROM social_follows WHERE (follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?)",
      )
      .bind(viewer, target, target, viewer),
  ]);
}
export async function listSocialFlares(
  viewer: string,
  options: {
    mode?: string;
    profile?: string;
    before?: string;
    beforeId?: string;
    drafts?: boolean;
  } = {},
) {
  const db = getD1(),
    rows = await db
      .prepare(
        `WITH viewer AS(SELECT ? id) SELECT f.*,p.name,p.type,p.verified,
 (SELECT count(*) FROM social_reactions WHERE flare_id=f.id AND kind='hit') hit,
 (SELECT count(*) FROM social_reactions WHERE flare_id=f.id AND kind='miss') miss,
 (SELECT count(*) FROM social_flips WHERE flare_id=f.id) flip,
 (SELECT count(*) FROM social_bunker WHERE flare_id=f.id) bunker,
 (SELECT kind FROM social_reactions WHERE flare_id=f.id AND profile_id=(SELECT id FROM viewer)) mine,
 EXISTS(SELECT 1 FROM social_bunker WHERE flare_id=f.id AND profile_id=(SELECT id FROM viewer)) saved,
 EXISTS(SELECT 1 FROM social_flips WHERE flare_id=f.id AND profile_id=(SELECT id FROM viewer)) flipped
 FROM social_flares f JOIN social_profiles p ON p.id=f.profile_id
 WHERE (${visibleFlare} OR (?=1 AND f.profile_id=(SELECT id FROM viewer) AND f.status='draft' AND p.status='active'))
 AND (?='' OR f.profile_id=?) AND (?='' OR f.created_at<? OR (f.created_at=? AND f.id<?))
 AND (?<>'following' OR f.profile_id=(SELECT id FROM viewer) OR EXISTS(SELECT 1 FROM social_follows WHERE follower_id=(SELECT id FROM viewer) AND following_id=f.profile_id) OR EXISTS(SELECT 1 FROM social_flips x JOIN social_follows y ON y.following_id=x.profile_id WHERE x.flare_id=f.id AND y.follower_id=(SELECT id FROM viewer) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=x.profile_id AND b.blocked_id=(SELECT id FROM viewer)) OR (b.blocked_id=x.profile_id AND b.blocker_id=(SELECT id FROM viewer)))))
 AND (?<>'bunker' OR EXISTS(SELECT 1 FROM social_bunker WHERE profile_id=(SELECT id FROM viewer) AND flare_id=f.id))
 ORDER BY f.created_at DESC,f.id DESC LIMIT 24`,
      )
      .bind(
        viewer,
        options.drafts ? 1 : 0,
        options.profile ?? "",
        options.profile ?? "",
        options.before ?? "",
        options.before ?? "",
        options.before ?? "",
        options.beforeId ?? "",
        options.mode ?? "discover",
        options.mode ?? "discover",
      )
      .all<Omit<SocialFlare, "images">>();
  const items = rows.results ?? [];
  if (!items.length) return [];
  const images = await db
    .prepare(
      `SELECT id,flare_id,alt,width,height,position FROM social_images WHERE flare_id IN (${items.map(() => "?").join(",")}) ORDER BY position`,
    )
    .bind(...items.map((f) => f.id))
    .all<
      SocialImage & {
        flare_id: string;
      }
    >();
  return items.map((f) => ({
    ...f,
    images: (images.results ?? []).filter((i) => i.flare_id === f.id),
  }));
}
export async function getSocialFlare(viewer: string, target: string) {
  const db = getD1(),
    owner = await db.prepare("SELECT profile_id FROM social_flares WHERE id=?").bind(target).first<{
      profile_id: string;
    }>();
  if (!owner) throw new SocialError("NOT_FOUND", 404);
  const rows = await db
    .prepare(
      `WITH viewer AS(SELECT ? id) SELECT f.id FROM social_flares f JOIN social_profiles p ON p.id=f.profile_id WHERE f.id=? AND (${visibleFlare} OR (f.profile_id=(SELECT id FROM viewer) AND f.status='draft' AND p.status='active'))`,
    )
    .bind(viewer, target)
    .first();
  if (!rows) throw new SocialError("NOT_FOUND", 404);
  // Detail lookup is unbounded by the feed page's date window.
  const f = await db
    .prepare(
      `SELECT f.*,p.name,p.type,p.verified,
 (SELECT count(*) FROM social_reactions WHERE flare_id=f.id AND kind='hit') hit,(SELECT count(*) FROM social_reactions WHERE flare_id=f.id AND kind='miss') miss,
 (SELECT count(*) FROM social_flips WHERE flare_id=f.id) flip,(SELECT count(*) FROM social_bunker WHERE flare_id=f.id) bunker,
 (SELECT kind FROM social_reactions WHERE flare_id=f.id AND profile_id=?) mine,
 EXISTS(SELECT 1 FROM social_bunker WHERE flare_id=f.id AND profile_id=?) saved,EXISTS(SELECT 1 FROM social_flips WHERE flare_id=f.id AND profile_id=?) flipped
 FROM social_flares f JOIN social_profiles p ON p.id=f.profile_id WHERE f.id=?`,
    )
    .bind(viewer, viewer, viewer, target)
    .first<SocialFlare>();
  if (!f) throw new SocialError("NOT_FOUND", 404);
  const images = await db
    .prepare(
      "SELECT id,alt,width,height,position FROM social_images WHERE flare_id=? ORDER BY position",
    )
    .bind(target)
    .all<SocialImage>();
  return { ...f, images: images.results ?? [] };
}
export async function saveSocialFlare(viewer: string, input: Record<string, unknown>) {
  const data = flareInput(input),
    db = getD1();
  await socialLimit(viewer, "post", 10, 600);
  const target = input.id ? opaqueId(input.id) : id(),
    at = now();
  const old = await db
    .prepare("SELECT profile_id,status,version FROM social_flares WHERE id=?")
    .bind(target)
    .first<{
      profile_id: string;
      status: string;
      version: number;
    }>();
  if (old && (old.profile_id !== viewer || old.status === "removed"))
    throw new SocialError("NOT_FOUND", 404);
  if (old && Number(input.version) !== old.version) throw new SocialError("VERSION_CONFLICT", 409);
  for (const image of data.images) {
    const row = await db
      .prepare(
        "SELECT id FROM social_images WHERE id=? AND profile_id=? AND (flare_id IS NULL OR flare_id=?)",
      )
      .bind(image.id, viewer, target)
      .first();
    if (!row) throw new SocialError("IMAGE_NOT_OWNED", 403);
  }
  const statements = [];
  if (old)
    statements.push(
      db
        .prepare(
          "UPDATE social_flares SET caption=?,tags_json=?,status=?,visibility=?,updated_at=?,version=version+1 WHERE id=? AND profile_id=? AND version=?",
        )
        .bind(
          data.caption,
          JSON.stringify(data.tags),
          data.status,
          data.visibility,
          at,
          target,
          viewer,
          old.version,
        ),
    );
  else
    statements.push(
      db
        .prepare(
          "INSERT INTO social_flares(id,profile_id,caption,tags_json,status,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        )
        .bind(
          target,
          viewer,
          data.caption,
          JSON.stringify(data.tags),
          data.status,
          data.visibility,
          at,
          at,
        ),
    );
  statements.push(
    db
      .prepare(
        `SELECT json(CASE WHEN changes()=1 AND EXISTS(SELECT 1 FROM social_flares WHERE id=? AND profile_id=? AND version=? AND updated_at=?) THEN '{}' ELSE 'version conflict' END)`,
      )
      .bind(target, viewer, old ? old.version + 1 : 1, at),
  );
  statements.push(
    db
      .prepare(
        "UPDATE social_images SET flare_id=NULL,position=0 WHERE flare_id=? AND profile_id=?",
      )
      .bind(target, viewer),
  );
  data.images.forEach((image, index) =>
    statements.push(
      db
        .prepare("UPDATE social_images SET flare_id=?,position=?,alt=? WHERE id=? AND profile_id=?")
        .bind(target, index, image.alt, image.id, viewer),
    ),
  );
  await db.batch(statements);
  return getSocialFlare(viewer, target);
}
export async function reactToFlare(viewer: string, target: string, action: string, on: boolean) {
  const f = await getSocialFlare(viewer, target);
  if (f.status !== "published") throw new SocialError("NOT_FOUND", 404);
  await socialLimit(viewer, "reaction", 120);
  const db = getD1();
  let inserted = false;
  if (action === "hit" || action === "miss") {
    if (on)
      inserted = wroteRow(
        await db
          .prepare(
            "INSERT INTO social_reactions(flare_id,profile_id,kind,created_at) VALUES(?,?,?,?) ON CONFLICT(flare_id,profile_id) DO UPDATE SET kind=excluded.kind,created_at=excluded.created_at WHERE social_reactions.kind<>excluded.kind",
          )
          .bind(target, viewer, action, now())
          .run(),
      );
    else
      await db
        .prepare("DELETE FROM social_reactions WHERE flare_id=? AND profile_id=? AND kind=?")
        .bind(target, viewer, action)
        .run();
  } else if (action === "flip" || action === "bunker") {
    const table = action === "flip" ? "social_flips" : "social_bunker";
    if (on)
      inserted = wroteRow(
        await db
          .prepare(
            `INSERT INTO ${table}(flare_id,profile_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING`,
          )
          .bind(target, viewer, now())
          .run(),
      );
    else
      await db
        .prepare(`DELETE FROM ${table} WHERE flare_id=? AND profile_id=?`)
        .bind(target, viewer)
        .run();
  } else throw new SocialError("INVALID_REACTION");
  if (inserted && action !== "bunker") await notify(f.profile_id, viewer, action, target);
  return getSocialFlare(viewer, target);
}
export async function reportSocial(viewer: string, input: Record<string, unknown>) {
  const kind = String(input.targetType),
    target = opaqueId(input.targetId),
    reason = String(input.reason),
    details = textValue(input.details, 2000);
  if (!(REPORT_REASONS as readonly string[]).includes(reason))
    throw new SocialError("INVALID_REASON");
  let owner = "";
  if (kind === "flare") {
    const flare = await getSocialFlare(viewer, target);
    if (flare.status !== "published") throw new SocialError("NOT_FOUND", 404);
    owner = flare.profile_id;
  } else if (kind === "profile") owner = (await socialProfile(viewer, target)).id;
  else throw new SocialError("INVALID_TARGET");
  await socialLimit(viewer, "report", 12, 3600);
  const reportId = id();
  await getD1()
    .prepare(
      "INSERT INTO social_reports(id,reporter_id,target_type,target_id,target_profile_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .bind(reportId, viewer, kind, target, owner, reason, details, now())
    .run();
  return { id: reportId, status: "Reported" };
}
