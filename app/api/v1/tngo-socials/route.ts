import { getD1 } from "../../../../db";

export async function GET() {
  const profiles = await getD1()
    .prepare(
      `
    WITH approved(provider,label,handle,profile_url,sort_order) AS (
      VALUES ('youtube','YouTube','@tngotv','https://www.youtube.com/@tngotv',0),
        ('instagram','Instagram','@tngo.tv','https://www.instagram.com/tngo.tv',1),
        ('x','X','@officialtngo','https://x.com/officialtngo',2),
        ('facebook','Facebook','@tngotv','https://www.facebook.com/tngotv',3)
    ), links AS (
      SELECT organization_id,channel_id,provider,label,handle,profile_url,visibility,sort_order
      FROM channel_social_links
      UNION ALL
      SELECT 'org_tngo','channel_tngo_originals',approved.provider,label,handle,profile_url,'public',sort_order
      FROM approved
      WHERE NOT EXISTS (
        SELECT 1 FROM channel_social_links saved
        WHERE saved.organization_id='org_tngo' AND saved.channel_id='channel_tngo_originals'
          AND saved.provider=approved.provider
      )
    )
    SELECT provider,label,handle,profile_url AS profileUrl
    FROM links link
    WHERE link.organization_id='org_tngo'
      AND link.channel_id='channel_tngo_originals'
      AND link.visibility='public'
      AND link.provider IN ('youtube','instagram','x','facebook')
      AND EXISTS (
        SELECT 1 FROM channels channel
        WHERE channel.id=link.channel_id
          AND channel.organization_id=link.organization_id
          AND channel.slug='tngo-originals'
          AND channel.channel_type='platform'
          AND channel.verification_status='verified'
          AND channel.publishing_status='active'
      )
    ORDER BY link.sort_order,link.provider
  `,
    )
    .all();
  return Response.json(
    { profiles: profiles.results },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
