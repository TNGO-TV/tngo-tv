import { getD1 } from "../../../../../../db";
import { launchManufacturerChannels } from "../../../../../../lib/domain/manufacturer-channels";

type RouteContext = { params: Promise<{ slug: string }> };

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
  if (!launchManufacturerChannels.some((channel) => channel.slug === slug)) {
    return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404 });
  }

  const result = await getD1()
    .prepare(`
      SELECT csl.provider, csl.label, csl.handle,
             csl.profile_url AS profileUrl
      FROM channel_social_links csl
      JOIN channels c
        ON c.id = csl.channel_id AND c.organization_id = csl.organization_id
      WHERE c.organization_id = 'org_tngo' AND c.slug = ?
        AND c.channel_type = 'manufacturer'
        AND c.verification_status = 'verified'
        AND c.publishing_status = 'active'
        AND csl.visibility = 'public'
      ORDER BY csl.sort_order ASC, csl.provider ASC, csl.label ASC
      LIMIT 20
    `)
    .bind(slug)
    .all<{ provider: string; label: string; handle: string; profileUrl: string }>();

  const links = result.results.flatMap((link) => {
    if (!allowedProviders.has(link.provider)) return [];
    try {
      const profileUrl = new URL(link.profileUrl);
      if (profileUrl.protocol !== "https:") return [];
      return [{ ...link, profileUrl: profileUrl.toString() }];
    } catch {
      return [];
    }
  });

  return Response.json(
    { links },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300" } },
  );
}
