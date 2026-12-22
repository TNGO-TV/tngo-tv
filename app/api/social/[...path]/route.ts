import { logError } from "../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  socialProfileMedia,
  socialConnections,
  nativeSocialCourses,
} from "../../../../lib/server/social-profiles";
import {
  listSocialReports,
  resolveSocialReport,
  socialWarnings,
  acknowledgeSocialWarning,
} from "../../../../lib/server/social-moderation";
import { getPublishedInstructorProfile } from "../../../../lib/server/instructor-public-profiles";
import { renderSocialImage } from "../../../../lib/server/social-images";
import { communityReport, handleSocialCommunity } from "../../../../lib/server/social-community";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { listBrandFeedFlares, mergeFeed } from "../../../../lib/server/brand-social";
import { getMediaBucket } from "../../../../lib/server/storage";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { boundedBody, socialJson, socialReply } from "../../../../lib/server/social-http";
import {
  blockProfile,
  currentSocialProfile,
  discoverProfiles,
  followProfile,
  getSocialFlare,
  id,
  listSocialFlares,
  now,
  reactToFlare,
  reportSocial,
  saveSocialFlare,
  saveSocialProfile,
  socialLimit,
  socialProfile,
  socialUser,
  SocialError,
} from "../../../../lib/server/social";
import { opaqueId, sanitiseFlareWebp } from "../../../../lib/domain/social";
import {
  messageInbox,
  messageHistory,
  updateMessageRead,
  reportSocialMessage,
  reportEncryptedMessage,
  handleE2eeCommand,
  type E2eeRelayNamespace,
} from "../../../../lib/server/social-messages";
type Context = {
  params: Promise<{
    path: string[];
  }>;
};
async function route(request: Request, context: Context): Promise<Response> {
  const { path } = await context.params;
  const [area, target, operation] = path,
    url = new URL(request.url),
    write = request.method !== "GET";
  if (
    [
      "stories",
      "story-source",
      "comments",
      "notifications",
      "settings",
      "onboarding",
      "export",
    ].includes(area)
  )
    return handleSocialCommunity(request, path);
  if (area === "moderation") {
    const auth = await requireStudioOwner(request, { sameOrigin: write });
    if (auth.response) return auth.response;
    return socialReply(
      async () => {
        if (!write) return listSocialReports();
        if (!target) throw new SocialError("INVALID_ACTION");
        return resolveSocialReport(auth.actor, target, await socialJson(request));
      },
      200,
      request,
    );
  }
  // Image responses remain private: cached public media must never bypass a new block or removal.
  if (area === "images" && target && request.method === "GET") {
    let profile;
    try {
      profile = await currentSocialProfile(request);
      const image = await getD1()
        .prepare("SELECT profile_id,flare_id,object_key,width,height FROM social_images WHERE id=?")
        .bind(opaqueId(target))
        .first<{
          profile_id: string;
          flare_id: string | null;
          object_key: string;
          width: number;
          height: number;
        }>();
      if (!image) throw new SocialError("NOT_FOUND", 404);
      if (image.flare_id) await getSocialFlare(profile.id, image.flare_id);
      else if (image.profile_id !== profile.id) throw new SocialError("NOT_FOUND", 404);
      const object = await getMediaBucket().get(image.object_key);
      if (!object) throw new SocialError("NOT_FOUND", 404);
      const width = Math.max(240, Math.min(1440, Number(url.searchParams.get("width")) || 720));
      const rendered = await renderSocialImage(
        object.body,
        width,
        request.headers.get("accept") ?? "image/webp",
      );
      return new Response(rendered.body, {
        headers: {
          "content-type": rendered.headers.get("content-type") ?? "image/webp",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          vary: "Accept",
        },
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
      if (area === "me" && !write) {
        const user = socialUser(request);
        const profile = await getD1()
          .prepare(
            "SELECT id,name,bio,type,privacy,channel_id,verified,status,onboarded,interests_json FROM social_profiles WHERE account_user_id=?",
          )
          .bind(user.accountUserId)
          .first();
        const channels = await getD1()
          .prepare(
            "SELECT c.id,c.slug,c.channel_type type,c.name FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id WHERE c.organization_id='org_tngo' AND m.account_user_id=? AND m.status='active' AND m.role IN ('brand_admin','brand_editor')",
          )
          .bind(user.accountUserId)
          .all();
        return { profile, displayName: user.displayName, channels: channels.results ?? [] };
      }
      if (area === "me" && request.method === "POST")
        return { profile: await saveSocialProfile(request, await socialJson(request)) };
      if (area === "e2ee" && path.length === 1) {
        // The Worker has already verified this request's Clerk session, issuer,
        // authorized party and account. Only this exact, cookie-free bearer
        // endpoint permits native writes without a browser Origin. Header shape
        // is not authentication: absent/invalid verified context still fails.
        // Browser and mixed-credential requests retain socialUser's origin guard.
        const nativeBearer =
          request.method === "POST" &&
          url.pathname === "/api/social/e2ee" &&
          !url.search &&
          /^Bearer\s+\S+$/i.test(request.headers.get("authorization")?.trim() ?? "") &&
          !["cookie", "origin", "referer", "sec-fetch-site", "sec-fetch-dest"].some((header) =>
            request.headers.has(header),
          );
        const verified = getCustomerContext();
        const user = nativeBearer
          ? verified?.user &&
            (verified.user.provider === "trigger" ||
              (verified.clerkSessionPresent && verified.user.provider === "clerk"))
            ? verified.user
            : null
          : socialUser(request);
        if (!user) throw new SocialError("SIGN_IN_REQUIRED", 401);
        const viewer = await getD1()
          .prepare("SELECT id,status FROM social_profiles WHERE account_user_id=?")
          .bind(user.accountUserId)
          .first<{ id: string; status: string }>();
        if (!viewer) throw new SocialError("PROFILE_REQUIRED", 409);
        if (viewer.status !== "active") throw new SocialError("ACCOUNT_UNAVAILABLE", 403);
        const bindings = env as unknown as {
          TNGO_E2EE_ENABLED?: string;
          E2EE_RELAY?: E2eeRelayNamespace;
        };
        const enabled = bindings.TNGO_E2EE_ENABLED === "true" && !!bindings.E2EE_RELAY;
        if (request.method === "GET")
          return {
            enabled,
            accountId: user.accountUserId,
            transport: "ephemeral-durable",
            ttlSeconds: 14 * 24 * 60 * 60,
            offlineDelivery: true,
          };
        if (!enabled || request.method !== "POST") throw new SocialError("E2EE_UNAVAILABLE", 503);
        return handleE2eeCommand(
          user.accountUserId,
          viewer.id,
          await socialJson(request, 32768),
          bindings.E2EE_RELAY!,
        );
      }
      const viewer = await currentSocialProfile(request);
      if (area === "messages") {
        if (request.method === "GET" && path.length === 1) return messageInbox(viewer.id);
        if (request.method === "GET" && path.length === 2)
          return messageHistory(
            viewer.id,
            opaqueId(target),
            url.searchParams.get("before") ?? undefined,
          );
        if (request.method === "POST" && target && path.length <= 3) {
          const input = await socialJson(request, 16384),
            peer = opaqueId(target);
          // Chats are end-to-end encrypted only. The older readable messages stay as a
          // read-only archive, so the server never stores new readable message text.
          if (!operation) throw new SocialError("ENCRYPTED_CHAT_REQUIRED", 410);
          if (operation === "read" || operation === "mute")
            return updateMessageRead(viewer.id, peer, input, operation === "mute");
        }
        throw new SocialError("NOT_FOUND", 404);
      }
      if (area === "warnings" && request.method === "GET" && !target)
        return socialWarnings(viewer.id);
      if (area === "warnings" && request.method === "POST" && target)
        return acknowledgeSocialWarning(viewer.id, target);
      if (area === "feed" && request.method === "GET") {
        const mode = url.searchParams.get("mode") ?? "discover",
          before = url.searchParams.get("before") ?? undefined,
          beforeId = url.searchParams.get("beforeId") ?? undefined;
        const members = await listSocialFlares(viewer.id, { mode, before, beforeId });
        // "For you" also carries the Flares that brand and creator channels post.
        if (mode !== "discover") return { items: members };
        const brands = await listBrandFeedFlares({ before, beforeId }).catch((error) => {
          logError("social.feed.brand-flares", error, { request });
          return [];
        });
        return { items: mergeFeed<{ id: string; created_at: string }>(members, brands) };
      }
      if (area === "bunker" && request.method === "GET")
        return { items: await listSocialFlares(viewer.id, { mode: "bunker" }) };
      if (area === "profiles" && request.method === "GET") {
        if (!target)
          return {
            profiles: await discoverProfiles(
              viewer.id,
              url.searchParams.get("q") ?? "",
              url.searchParams.get("type") ?? "",
              url.searchParams.get("mode") ?? "discover",
            ),
          };
        const profile = await socialProfile(viewer.id, opaqueId(target));
        if (operation === "media")
          return socialProfileMedia(
            viewer.id,
            profile.id,
            url.searchParams.get("kind") ?? "stories",
          );
        if (operation === "connections")
          return socialConnections(
            viewer.id,
            profile.id,
            url.searchParams.get("mode") ?? "followers",
            url.searchParams.get("beforeName") ?? "",
            url.searchParams.get("beforeId") ?? "",
          );
        if (operation === "flares")
          return {
            items: await listSocialFlares(viewer.id, {
              profile: profile.id,
              drafts: profile.id === viewer.id,
              before: url.searchParams.get("before") ?? undefined,
              beforeId: url.searchParams.get("beforeId") ?? undefined,
            }),
          };
        const nativeCourses =
          profile.type === "instructor" ? await nativeSocialCourses(viewer.id, profile.id) : null;
        const instructor =
          nativeCourses === null && profile.type === "instructor" && profile.channel_slug
            ? await getPublishedInstructorProfile(profile.channel_slug)
            : null;
        return {
          profile,
          courses: nativeCourses ?? instructor?.courses ?? [],
          items: await listSocialFlares(viewer.id, {
            profile: target,
            drafts: target === viewer.id,
          }),
        };
      }
      if (area === "profiles" && target && write) {
        const input = await socialJson(request);
        if (operation === "follow")
          await followProfile(viewer.id, opaqueId(target), input.on === true);
        else if (operation === "block")
          await blockProfile(viewer.id, opaqueId(target), input.on === true);
        else throw new SocialError("NOT_FOUND", 404);
        return { ok: true };
      }
      if (area === "flares" && request.method === "GET") {
        if (!target)
          return { items: await listSocialFlares(viewer.id, { profile: viewer.id, drafts: true }) };
        return { flare: await getSocialFlare(viewer.id, opaqueId(target)) };
      }
      if (area === "flares" && request.method === "POST") {
        const input = await socialJson(request);
        if (target && operation === "reaction")
          return {
            flare: await reactToFlare(
              viewer.id,
              opaqueId(target),
              String(input.action),
              input.on === true,
            ),
          };
        if (!target) return { flare: await saveSocialFlare(viewer.id, input) };
      }
      if (area === "images" && request.method === "POST" && !target) {
        await socialLimit(viewer.id, "image", 30, 600);
        const image = sanitiseFlareWebp(await boundedBody(request, 12 * 1024 * 1024));
        const rendered = await renderSocialImage(
          new Blob([image.bytes.buffer as ArrayBuffer]).stream(),
          1080,
          "image/webp",
        );
        const clean = sanitiseFlareWebp(new Uint8Array(await rendered.arrayBuffer()));
        const imageId = id(),
          key = `social/${viewer.id}/${imageId}.webp`;
        await getMediaBucket().put(key, clean.bytes, {
          httpMetadata: { contentType: "image/webp" },
        });
        try {
          await getD1()
            .prepare(
              "INSERT INTO social_images(id,profile_id,object_key,width,height,created_at) VALUES(?,?,?,?,?,?)",
            )
            .bind(imageId, viewer.id, key, clean.width, clean.height, now())
            .run();
        } catch (e) {
          await getMediaBucket().delete(key);
          throw e;
        }
        return {
          image: { id: imageId, width: clean.width, height: clean.height, alt: "", position: 0 },
        };
      }
      if (area === "reports" && request.method === "POST") {
        const input = await socialJson(request);
        if (input.targetType === "encrypted_message")
          return reportEncryptedMessage(viewer.id, input);
        if (input.targetType === "message") return reportSocialMessage(viewer.id, input);
        return ["story", "comment"].includes(String(input.targetType))
          ? communityReport(viewer.id, input)
          : reportSocial(viewer.id, input);
      }
      throw new SocialError("NOT_FOUND", 404);
    },
    200,
    request,
  );
}
export const GET = route;
export const POST = route;
