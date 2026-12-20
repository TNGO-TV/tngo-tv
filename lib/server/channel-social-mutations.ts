import type { BrandStudioRole } from "./brand-studio";
type Guard = { clause: string; binds: Array<string | number | null> };
/** Recheck the authenticated actor against current exact workspace membership inside the write. */
export function socialMutationAuthority(
  channelId: string,
  actor: string,
  role: BrandStudioRole,
  accountUserId: string,
): Guard {
  const owner = role === "owner";
  return {
    clause: `EXISTS (
      SELECT 1 FROM channels c JOIN channel_studio_workspaces w
        ON w.channel_id=c.id AND w.organization_id=c.organization_id
      WHERE c.organization_id='org_tngo' AND c.id=?
        AND c.channel_type IN ('manufacturer','creator','business')
        AND w.status='active' AND w.template_key='standard_channel_v1'
        AND ${
          owner
            ? `EXISTS (SELECT 1 FROM organization_memberships m
          WHERE m.organization_id=c.organization_id AND m.account_user_id=?
            AND m.status='active' AND m.role IN ('owner','platform_owner'))`
            : `EXISTS (SELECT 1 FROM channel_memberships m
          WHERE m.organization_id=c.organization_id AND m.channel_id=c.id
            AND m.account_user_id=? AND m.status='active'
            AND m.role IN ('brand_admin','brand_editor'))`
        }
    )`,
    binds: [channelId, accountUserId],
  };
}
/** Malformed JSON deliberately aborts the entire D1 batch when either durable receipt is absent. */
export function socialMutationAssertion(
  db: D1Database,
  input: {
    channelId: string;
    actor: string;
    linkId: string;
    version: number;
    visibility: string;
    at: string;
    action: string;
    mutationToken: string;
    authority: Guard;
  },
) {
  return db
    .prepare(
      `SELECT json(CASE WHEN
    EXISTS (SELECT 1 FROM channel_social_links
      WHERE organization_id='org_tngo' AND channel_id=? AND id=? AND version=?
        AND visibility=? AND updated_by=? AND updated_at=?)
    AND EXISTS (SELECT 1 FROM channel_audit_events
      WHERE organization_id='org_tngo' AND channel_id=? AND entity_type='channel_social_link'
        AND entity_id=? AND actor_email=? AND action=?
        AND json_extract(payload_json,'$.mutationToken')=?)
    AND ${input.authority.clause}
    THEN '{}' ELSE 'social mutation conflict' END)`,
    )
    .bind(
      input.channelId,
      input.linkId,
      input.version,
      input.visibility,
      input.actor,
      input.at,
      input.channelId,
      input.linkId,
      input.actor,
      input.action,
      input.mutationToken,
      ...input.authority.binds,
    );
}
