import type { BrandStudioRole } from "./brand-studio";
type Guard = { clause: string; binds: Array<string | number | null> };
export function artworkMutationAuthority(
  channelId: string,
  actor: string,
  role: BrandStudioRole,
  accountUserId: string,
): Guard {
  const owner = role === "owner";
  return {
    clause: `EXISTS (SELECT 1 FROM channels c JOIN channel_studio_workspaces w
      ON w.channel_id=c.id AND w.organization_id=c.organization_id
      WHERE c.organization_id='org_tngo' AND c.id=?
        AND c.channel_type IN ('manufacturer','creator','range','instructor','business')
        AND w.status='active' AND w.template_key='standard_channel_v1'
        AND ${
          owner
            ? `EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=c.organization_id
          AND m.user_email=? AND m.status='active' AND m.role IN ('owner','platform_owner'))`
            : `EXISTS(SELECT 1 FROM channel_memberships m WHERE m.organization_id=c.organization_id AND m.channel_id=c.id
          AND m.user_email=? AND m.account_user_id=? AND m.status='active' AND m.role IN ('brand_admin','brand_editor'))`
        })`,
    binds: [channelId, actor, ...(owner ? [] : [accountUserId])],
  };
}
/** Assert durable artwork and audit receipts inside the same batch; failure rolls back every SQL write. */
export function artworkMutationAssertion(
  db: D1Database,
  input: {
    id: string;
    channelId: string;
    slot: string;
    assetId: string;
    version: number;
    status: string;
    actor: string;
    at: string;
    action: string;
    mutationToken: string;
    authority: Guard;
  },
) {
  return db
    .prepare(
      `SELECT json(CASE WHEN EXISTS(SELECT 1 FROM channel_artwork_assets
    WHERE organization_id='org_tngo' AND id=? AND channel_id=? AND slot=? AND asset_id=?
      AND version=? AND status=? AND updated_at=?)
    AND EXISTS(SELECT 1 FROM channel_audit_events WHERE organization_id='org_tngo'
      AND channel_id=? AND entity_type='channel_artwork_asset' AND entity_id=? AND actor_email=?
      AND action=? AND json_extract(payload_json,'$.mutationToken')=?)
    AND ${input.authority.clause}
    THEN '{}' ELSE 'artwork mutation conflict' END)`,
    )
    .bind(
      input.id,
      input.channelId,
      input.slot,
      input.assetId,
      input.version,
      input.status,
      input.at,
      input.channelId,
      input.id,
      input.actor,
      input.action,
      input.mutationToken,
      ...input.authority.binds,
    );
}
