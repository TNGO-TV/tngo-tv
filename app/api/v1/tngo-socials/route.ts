import { getD1 } from "../../../../db";

export async function GET() {
  const profiles = await getD1().prepare(`
    SELECT provider,label,handle,profile_url AS profileUrl
    FROM channel_social_links link
    WHERE link.organization_id='org_tngo'
      AND link.channel_id='channel_tngo_originals'
      AND link.visibility='public'
      AND link.provider IN ('youtube','instagram','x')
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
  `).all();
  return Response.json({ profiles: profiles.results }, { headers: { "cache-control": "public, max-age=300" } });
}
