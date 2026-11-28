import { getD1 } from "../../../../../../db";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";
import { getPublishedCreatorProfile } from "../../../../../../lib/server/creator-public-profiles";
import { getPublishedBusinessProfile } from "../../../../../../lib/server/business-public-profiles";

type RouteContext = { params: Promise<{ slug: string }> };
const headers = { "cache-control": "no-store" };
const allowedProviders = new Set([
  "website",
  "youtube",
  "facebook",
  "instagram",
  "x",
  "tiktok",
  "rumble",
  "twitch",
  "linkedin",
]);

export async function GET(_request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const db = getD1();
  const channel = await db
    .prepare(
      `
    SELECT c.id, c.channel_type AS kind FROM channels c
    WHERE c.organization_id='org_tngo' AND c.slug=?
      AND c.channel_type IN ('manufacturer','creator','business')
      AND c.verification_status = 'verified' AND c.publishing_status = 'active'
      AND (c.channel_type='manufacturer' OR EXISTS (
        SELECT 1 FROM channel_studio_workspaces w
        WHERE w.channel_id=c.id AND w.organization_id=c.organization_id
          AND w.status='active' AND w.template_key='standard_channel_v1'))
  `,
    )
    .bind(slug)
    .first<{ id: string; kind: "manufacturer" | "creator" | "business" }>();
  if (!channel) return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404, headers });

  const result = await db
    .prepare(
      `
    SELECT csl.provider, csl.label, csl.handle, csl.profile_url AS profileUrl
    FROM channel_social_links csl
    WHERE csl.organization_id='org_tngo' AND csl.channel_id=? AND csl.visibility = 'public'
    ORDER BY csl.sort_order ASC, csl.provider ASC, csl.label ASC LIMIT 20
  `,
    )
    .bind(channel.id)
    .all<{ provider: string; label: string; handle: string; profileUrl: string }>();

  // Resolve the current approved public identity after reading links. Private drafts,
  // withdrawn snapshots, revoked artwork/identity and inactive workspaces stay private.
  const published =
    channel.kind === "creator"
      ? await getPublishedCreatorProfile(slug)
      : channel.kind === "business"
        ? await getPublishedBusinessProfile(slug)
        : await getVerifiedBrandChannel(slug);
  if (!published) return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404, headers });

  const links = result.results.flatMap((link) => {
    if (!allowedProviders.has(link.provider)) return [];
    try {
      const profileUrl = new URL(link.profileUrl);
      if (
        profileUrl.protocol !== "https:" ||
        profileUrl.username ||
        profileUrl.password ||
        !profileUrl.hostname.includes(".")
      )
        return [];
      profileUrl.hash = "";
      return [
        {
          provider: link.provider,
          label: link.label,
          handle: link.handle,
          profileUrl: profileUrl.toString(),
        },
      ];
    } catch {
      return [];
    }
  });
  return Response.json({ links }, { headers });
}
