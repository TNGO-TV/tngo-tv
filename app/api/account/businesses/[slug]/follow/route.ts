import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  currentSocialProfile,
  socialProfile,
  followProfile,
  SocialError,
} from "../../../../../../lib/server/social";
import { getPublishedBusinessProfile } from "../../../../../../lib/server/business-public-profiles";
const headers = { "cache-control": "private, no-store" };
async function handle(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const viewer = await currentSocialProfile(request);
    const { slug } = await context.params;
    if (!(await getPublishedBusinessProfile(slug)))
      return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404, headers });
    const target = await getD1()
      .prepare(
        `SELECT profile.id FROM social_profiles profile JOIN channels channel ON channel.id=profile.channel_id
      WHERE channel.organization_id='org_tngo' AND channel.slug=? AND channel.channel_type='business' AND profile.type='brand'
      AND profile.status='active' ORDER BY profile.created_at,profile.id LIMIT 1`,
      )
      .bind(slug)
      .first<{ id: string }>();
    if (!target) return Response.json({ error: "PROFILE_NOT_FOUND" }, { status: 404, headers });
    if (request.method !== "GET")
      await followProfile(viewer.id, target.id, request.method === "PUT");
    const profile = await socialProfile(viewer.id, target.id);
    return Response.json({ following: Boolean(profile.following) }, { headers });
  } catch (error) {
    const status = error instanceof SocialError ? error.status : 503;
    if (
      status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.account.follow-businesses", error, { request, status });
    return Response.json(
      { error: error instanceof SocialError ? error.code : "FOLLOW_UNAVAILABLE" },
      { status, headers },
    );
  }
}
export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
