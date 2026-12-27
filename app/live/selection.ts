import { getD1 } from "../../db";

// The schedule is controlled by TNGO. Never choose a show from a viewer's URL.
export async function scheduledBroadcast() {
  return getD1()
    .prepare(
      `SELECT s.id, s.title FROM live_shows s
 JOIN broadcast_events e ON e.id=s.event_id
 JOIN channels c ON c.id=e.channel_id AND c.organization_id=e.organization_id
 WHERE s.status='published' AND s.starts_at<=? AND e.status='forwarding'
 AND e.organization_id=? AND e.channel_id=? AND e.content_policy='general'
 AND c.verification_status='verified' AND c.publishing_status='active'
 AND s.current_product_id IS NULL AND NOT EXISTS
 (SELECT 1 FROM live_show_products p WHERE p.show_id=s.id)
 ORDER BY s.starts_at DESC, s.id LIMIT 1`,
    )
    .bind(new Date().toISOString(), "org_tngo", "channel_tngo_originals")
    .first<{ id: string; title: string }>();
}
