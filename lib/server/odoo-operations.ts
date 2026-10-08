import { capabilityReadiness, OdooOperationsError, ODOO_OPERATIONS_ACTION, ODOO_OPERATIONS_TOPIC,
  operationsWorkflows, operationTarget, parseOdooOperationInput, sourceWorkflows,
  type OperationSourceKind, type OperationSource, type OperationReceipt } from "../domain/odoo-operations";
import { sha256Hex } from "./crypto";
import { exactPlanDestinationsReadySql } from "./distribution-readiness";

type Database = D1Database | D1DatabaseSession;
type SourceRow = { id: string; version: number; label: string; snapshotJson: string; accountReadiness: OperationSource["accountReadiness"] };
const ownerSql = `EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo'
  AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))`;

// This local preparation grants no rights. Only media with current recorded rights
// and a usable signed archive can be referenced; neither publication flag is changed.
const mediaJoins = `JOIN official_channel_media om ON om.id=SOURCE_MEDIA_ID AND om.organization_id='org_tngo'
  JOIN channels ch ON ch.id=om.channel_id AND ch.organization_id=om.organization_id
  JOIN channel_studio_workspaces ws ON ws.channel_id=ch.id AND ws.organization_id=ch.organization_id AND ws.status='active'
  JOIN media_assets ma ON ma.id=om.archive_asset_id AND ma.organization_id=om.organization_id
  JOIN media_uploads mu ON mu.asset_id=ma.id AND mu.organization_id=om.organization_id AND mu.channel_id=om.channel_id AND mu.target_media_id=om.id`;
const mediaWhere = `ch.verification_status='verified' AND ch.publishing_status='active'
  AND om.media_kind='video' AND om.inclusion_status IN ('included_private','included_public')
  AND om.release_status IN ('draft_only','public_preview') AND om.automatic_publish=0 AND om.automatic_syndication=0
  AND ma.status='ready' AND ma.byte_size>0 AND ma.video_provider='cloudflare_stream' AND ma.stream_access_policy='signed_required'
  AND mu.rights_confirmed=1 AND mu.public_release_confirmed=1 AND mu.music_rights_status IN ('none','owned','licensed')
  AND ((ma.archive_provider='r2_owned' AND mu.status='archive_validated' AND mu.archive_verification_status='verified'
    AND mu.archive_verified_at IS NOT NULL AND (length(ma.sha256)=64 OR length(mu.integrity_manifest_sha256)=64))
    OR (ma.archive_provider='cloudflare_stream' AND mu.status='complete' AND mu.archive_verification_status='provider_managed'
      AND length(ma.provider_asset_id)=32 AND mu.provider_upload_id='stream-tus:'||ma.provider_asset_id
      AND EXISTS(SELECT 1 FROM stream_direct_uploads ds WHERE ds.organization_id=om.organization_id
        AND ds.channel_id=om.channel_id AND ds.asset_id=ma.id AND ds.media_id=om.id AND ds.upload_id=mu.id AND ds.status='ready')))`;

const sourceSql: Record<OperationSourceKind, string> = {
  editorial_draft: `SELECT ev.media_id AS id,ev.version AS version,ev.curated_title AS label,'not_applicable' AS accountReadiness,
    json_object('editorialId',ev.id,'version',ev.version,'title',ev.curated_title,'synopsis',ev.curated_synopsis,
      'section',ev.channel_section,'artwork',ev.card_artwork_path,'disclosure',ev.artwork_disclosure,
      'mediaId',om.id,'archiveId',ma.id,'archiveSha',ma.sha256,'uploadVersion',mu.version,
      'release',om.release_status,'releaseVersion',om.release_version) AS snapshotJson
    FROM official_channel_media_editorial_versions ev ${mediaJoins.replace('SOURCE_MEDIA_ID', 'ev.media_id')}
    WHERE ${mediaWhere} AND ev.status='draft' AND ev.version=(SELECT max(latest.version)
      FROM official_channel_media_editorial_versions latest WHERE latest.media_id=ev.media_id)`,
  partner_message: `SELECT pm.id,pm.version,pm.internal_name AS label,'not_applicable' AS accountReadiness,
    json_object('id',pm.id,'version',pm.version,'partner',pm.partner_name,'disclosure',pm.disclosure_label,
      'headline',pm.headline,'body',pm.body,'cta',pm.cta_label,'asset',pm.desktop_asset_id,'assetSha',asset.sha256,
      'alt',pm.alt_text,'destination',pm.destination_url,'slot',pm.slot_key,'theme',pm.presentation_theme,
      'startsAt',pm.starts_at,'endsAt',pm.ends_at) AS snapshotJson
    FROM partner_messages pm LEFT JOIN media_assets asset ON asset.id=pm.desktop_asset_id AND asset.organization_id=pm.organization_id
    WHERE pm.organization_id='org_tngo' AND pm.status='draft' AND pm.archived_at IS NULL AND pm.deleted_at IS NULL
      AND (pm.desktop_asset_id IS NULL OR (asset.id IS NOT NULL AND asset.status='ready' AND asset.kind='partner_banner_image'))`,
  newsletter_audience: `SELECT 'current-newsletter' AS id,coalesce(sum(version),0) AS version,
    'Current newsletter consent snapshot' AS label,'not_applicable' AS accountReadiness,
    coalesce(json_group_array(json_object('id',id,'version',version,'status',status)),'[]') AS snapshotJson
    FROM (SELECT id,version,status FROM newsletter_preferences WHERE organization_id='org_tngo' ORDER BY id)`,
  distribution_plan: `SELECT p.id,p.current_version_number AS version,pv.destination_title AS label,
    CASE WHEN ${exactPlanDestinationsReadySql('p')} THEN 'ready' ELSE 'needs_configuration' END AS accountReadiness,
    json_object('planId',p.id,'planVersion',p.version,'versionId',pv.id,'channelId',p.channel_id,'snapshot',pv.snapshot_json,'snapshotSha',pv.snapshot_sha256,
      'destinationSetSha',pv.destination_set_sha256,'approvalId',ae.id,'approvalSha',ae.evidence_sha256,
      'screeningStatus',pv.screening_status,'screeningPolicyVersion',pv.screening_policy_version,'screeningResultJson',pv.screening_result_json,
      'confirmationId',fc.id,'confirmationSha',fc.confirmation_sha256,'confirmationActor',fc.actor_email,'scheduledFor',pv.scheduled_for,
      'mediaId',om.id,'archiveId',ma.id,'archiveSha',ma.sha256,'archiveProvider',ma.archive_provider,'archiveBytes',ma.byte_size,
      'manifestSha',mu.integrity_manifest_sha256,'providerAssetId',ma.provider_asset_id,
      'uploadVersion',mu.version,'release',om.release_status,'releaseVersion',om.release_version,
      'destinations',json((SELECT json_group_array(json(destination_json)) FROM (SELECT json_object('id',d.id,'provider',c.provider,'authMode',c.auth_mode,
        'destinationVersion',d.version,'connectionId',c.id,'connectionVersion',c.version,'status',d.status,'connectionStatus',c.status) AS destination_json
        FROM media_distribution_plan_version_destinations vd
        JOIN channel_distribution_destinations d ON d.id=vd.destination_id AND d.organization_id=vd.organization_id AND d.channel_id=vd.channel_id
        JOIN channel_distribution_connections c ON c.id=d.connection_id AND c.organization_id=d.organization_id AND c.channel_id=d.channel_id
        WHERE vd.plan_version_id=pv.id AND vd.organization_id=p.organization_id AND vd.channel_id=p.channel_id ORDER BY d.id)))) AS snapshotJson
    FROM media_distribution_plans p
    JOIN media_distribution_plan_versions pv ON pv.plan_id=p.id AND pv.organization_id=p.organization_id AND pv.channel_id=p.channel_id AND pv.revision_number=p.current_version_number
    JOIN media_distribution_approval_events ae ON ae.plan_version_id=pv.id AND ae.plan_id=p.id AND ae.organization_id=p.organization_id AND ae.channel_id=p.channel_id AND ae.event_type='approved' AND ae.actor_role='platform_owner'
    JOIN media_distribution_final_confirmations fc ON fc.approval_event_id=ae.id AND fc.plan_id=p.id AND fc.plan_version_id=pv.id AND fc.organization_id=p.organization_id AND fc.channel_id=p.channel_id
      AND fc.actor_role='brand_admin' AND fc.actor_email<>ae.actor_email AND fc.snapshot_sha256=pv.snapshot_sha256 AND fc.destination_set_sha256=pv.destination_set_sha256 AND fc.scheduled_for IS pv.scheduled_for
    ${mediaJoins.replace('SOURCE_MEDIA_ID', 'p.media_id')}
    WHERE p.organization_id='org_tngo' AND p.channel_id=om.channel_id AND p.distribution_kind='vod_publish'
      AND p.status IN ('confirmed','scheduled','ready_for_dispatch') AND p.automatic_dispatch=0 AND p.cancelled_at IS NULL AND p.revoked_at IS NULL
      AND pv.screening_status IN ('passed','warning') AND ${mediaWhere}
      AND NOT EXISTS(SELECT 1 FROM media_distribution_approval_events revoked WHERE revoked.supersedes_approval_id=ae.id AND revoked.event_type='revoked')
      AND EXISTS(SELECT 1 FROM media_distribution_plan_version_destinations vd WHERE vd.plan_version_id=pv.id AND vd.organization_id=p.organization_id AND vd.channel_id=p.channel_id)
      AND NOT EXISTS(SELECT 1 FROM media_distribution_plan_version_destinations vd
        LEFT JOIN channel_distribution_destinations d ON d.id=vd.destination_id AND d.organization_id=vd.organization_id AND d.channel_id=vd.channel_id
        LEFT JOIN channel_distribution_connections c ON c.id=d.connection_id AND c.organization_id=d.organization_id AND c.channel_id=d.channel_id
        WHERE vd.plan_version_id=pv.id AND (vd.organization_id<>p.organization_id OR vd.channel_id<>p.channel_id OR d.id IS NULL OR c.id IS NULL
          OR d.status IN ('disabled','revoked') OR c.status IN ('revocation_pending','revoked')))`,
};

async function requireCurrentOwner(db: Database, actor: string) {
  if (!actor || !await db.prepare(`SELECT 1 AS allowed WHERE ${ownerSql}`).bind(actor).first()) throw new OdooOperationsError('STUDIO_OWNER_REQUIRED', 403);
}
async function scopeFor(actor: string, accountUserId: string) {
  if (typeof accountUserId !== 'string' || !accountUserId.trim() || accountUserId.length > 200) throw new OdooOperationsError('OWNER_IDENTITY_REQUIRED', 403);
  return sha256Hex(JSON.stringify(['odoo-operations-v1', 'org_tngo', 1, 1, actor, accountUserId]));
}

async function projectSource(kind: OperationSourceKind, row: SourceRow): Promise<OperationSource | null> {
  if (!Number.isSafeInteger(row.version) || row.version < 0) return null;
  if (kind === 'distribution_plan') {
    try {
      const data = JSON.parse(row.snapshotJson);
      const snapshot = JSON.parse(data.snapshot);
      const ids = data.destinations.map((destination: { id: string }) => destination.id).sort();
      const approvalSha = await sha256Hex(JSON.stringify({ planVersionId: data.versionId, screeningStatus: data.screeningStatus,
        screeningPolicyVersion: data.screeningPolicyVersion, screeningResultJson: data.screeningResultJson,
        snapshotSha256: data.snapshotSha, destinationSetSha256: data.destinationSetSha }));
      const confirmationSha = await sha256Hex(JSON.stringify({ planId: data.planId, planVersionId: data.versionId,
        approvalEventId: data.approvalId, actor: data.confirmationActor, actorRole: 'brand_admin', snapshotSha256: data.snapshotSha,
        destinationSetSha256: data.destinationSetSha, scheduledFor: data.scheduledFor, automaticDispatch: false }));
      if (await sha256Hex(data.snapshot) !== data.snapshotSha || await sha256Hex(JSON.stringify(ids)) !== data.destinationSetSha
        || approvalSha !== data.approvalSha || confirmationSha !== data.confirmationSha
        || snapshot.schemaVersion !== 1 || snapshot.organizationId !== 'org_tngo' || snapshot.channelId !== data.channelId || snapshot.distributionKind !== 'vod_publish'
        || snapshot.automaticDispatch !== false || snapshot.media?.id !== data.mediaId || snapshot.media?.archiveAssetId !== data.archiveId
        || snapshot.media?.archiveByteSize !== data.archiveBytes || snapshot.media?.archiveSha256 !== data.archiveSha
        || (data.archiveProvider === 'cloudflare_stream' ? snapshot.media?.providerCustody?.providerAssetId !== data.providerAssetId
          : snapshot.media?.archiveIntegrity?.digest !== (data.archiveSha ?? data.manifestSha))
        || !Array.isArray(snapshot.destinations) || snapshot.destinations.length !== ids.length
        || JSON.stringify(snapshot.destinations.map((destination: { id: string }) => destination.id).sort()) !== JSON.stringify(ids)
        || data.destinations.some((destination: { id: string; provider: string; authMode: string }) => !snapshot.destinations.some(
          (saved: { id: string; provider: string; authMode: string }) => saved.id === destination.id && saved.provider === destination.provider && saved.authMode === destination.authMode))) return null;
    } catch { return null; }
  }
  return { kind, id: row.id, version: row.version, sha256: await sha256Hex(row.snapshotJson), label: row.label,
    workflowIds: sourceWorkflows(kind), target: operationTarget(kind), accountReadiness: row.accountReadiness };
}
async function currentSource(db: Database, kind: OperationSourceKind, id: string) {
  const row = await db.prepare(`SELECT * FROM (${sourceSql[kind]}) WHERE id=?`).bind(id).first<SourceRow>();
  const source = row && await projectSource(kind, row);
  if (!row || !source) throw new OdooOperationsError('SOURCE_UNAVAILABLE');
  return { row, source };
}

type StoredPayload = { organizationId: 'org_tngo'; companyId: 1; siteId: 1; requestSha256: string; receipt: OperationReceipt };
async function storedReceipt(db: Database, id: string): Promise<StoredPayload | null> {
  const row = await db.prepare(`SELECT o.payload_json AS payload FROM outbox_events o JOIN audit_events a
    ON a.id=o.id AND a.organization_id=o.organization_id AND a.entity_id=o.aggregate_id AND a.payload_json=o.payload_json
    WHERE o.id=? AND o.organization_id='org_tngo' AND o.topic=? AND o.aggregate_type='odoo_operation_preparation'
      AND a.action=? AND a.entity_type='odoo_operation_preparation'`).bind(id, ODOO_OPERATIONS_TOPIC, ODOO_OPERATIONS_ACTION).first<{ payload: string }>();
  if (!row) return null;
  try {
    const value = JSON.parse(row.payload) as StoredPayload;
    if (value.organizationId !== 'org_tngo' || value.companyId !== 1 || value.siteId !== 1 || value.receipt?.id !== id
      || value.receipt.state !== 'inactive' || value.receipt.remoteConfirmation !== 'not_requested') throw new Error();
    return value;
  } catch { throw new OdooOperationsError('PREPARATION_RECEIPT_INVALID', 503); }
}

export async function getOdooOperationsDashboard(db: Database, actor: string, accountUserId: string,
  options: { bridgeConfigured?: boolean; capabilityEvidence?: unknown; now?: number } = {}) {
  await requireCurrentOwner(db, actor);
  const preparationScope = await scopeFor(actor, accountUserId);
  const sources: OperationSource[] = [];
  for (const kind of Object.keys(sourceSql) as OperationSourceKind[]) {
    const rows = await db.prepare(`SELECT * FROM (${sourceSql[kind]}) ORDER BY id LIMIT 75`).all<SourceRow>();
    for (const row of rows.results ?? []) { const source = await projectSource(kind, row); if (source) sources.push(source); }
  }
  const rows = await db.prepare(`SELECT id FROM outbox_events WHERE organization_id='org_tngo' AND topic=?
    AND aggregate_type='odoo_operation_preparation' ORDER BY created_at DESC,id LIMIT 100`).bind(ODOO_OPERATIONS_TOPIC).all<{ id: string }>();
  const receipts: OperationReceipt[] = [];
  for (const row of rows.results ?? []) { const value = await storedReceipt(db, row.id); if (value) receipts.push(value.receipt); }
  return { organizationId: 'org_tngo' as const, companyId: 1 as const, siteId: 1 as const, preparationScope,
    workflows: operationsWorkflows(), sources, receipts,
    readiness: { bridge: options.bridgeConfigured ? 'configured' as const : 'needs_configuration' as const,
      capabilities: capabilityReadiness(options.capabilityEvidence, options.now), remoteConfirmation: 'not_requested' as const } };
}

export async function prepareOdooOperation(db: Database, value: unknown, actor: string, accountUserId: string) {
  const input = parseOdooOperationInput(value);
  await requireCurrentOwner(db, actor);
  if (input.preparationScope !== await scopeFor(actor, accountUserId)) throw new OdooOperationsError('PREPARATION_SCOPE_CHANGED');
  const { row, source } = await currentSource(db, input.sourceKind, input.sourceId);
  if (source.version !== input.sourceVersion || source.sha256 !== input.sourceSha256) throw new OdooOperationsError('SOURCE_CHANGED');
  const id = 'odoo_op_' + await sha256Hex(JSON.stringify(['org_tngo', 1, 1, input.workflowId, input.workflowVersion,
    input.sourceKind, input.sourceId, input.sourceVersion, input.target]));
  // The command is actor-independent; its authorization scope is checked separately.
  const requestSha256 = await sha256Hex(JSON.stringify([input.workflowId, input.workflowVersion, input.sourceKind,
    input.sourceId, input.sourceVersion, input.sourceSha256, input.target]));
  const reconcile = async () => {
    const stored = await storedReceipt(db, id);
    if (!stored) return null;
    if (stored.requestSha256 !== requestSha256) throw new OdooOperationsError('PREPARATION_CONFLICT');
    return { receipt: stored.receipt, replayed: true };
  };
  const replay = await reconcile(); if (replay) return replay;
  const receipt: OperationReceipt = { id, workflowId: input.workflowId, workflowVersion: 1, sourceKind: input.sourceKind,
    sourceId: input.sourceId, sourceVersion: input.sourceVersion, sourceSha256: input.sourceSha256, target: input.target,
    state: 'inactive', preparedAt: new Date().toISOString(), remoteConfirmation: 'not_requested' };
  const payload = JSON.stringify({ organizationId: 'org_tngo', companyId: 1, siteId: 1, requestSha256, receipt } satisfies StoredPayload);
  const guard = `${ownerSql} AND EXISTS(SELECT 1 FROM (${sourceSql[input.sourceKind]}) current_source
    WHERE current_source.id=? AND current_source.version=? AND current_source.snapshotJson=?)`;
  const guardArgs = [actor, input.sourceId, input.sourceVersion, row.snapshotJson];
  try {
    await db.batch([
      db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
        SELECT ?,'org_tngo',?,?,'odoo_operation_preparation',?,?,? WHERE ${guard}`).bind(id, actor, ODOO_OPERATIONS_ACTION, id, id, payload, ...guardArgs),
      db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
        SELECT ?,'org_tngo',?,'odoo_operation_preparation',?,?,? WHERE ${guard}
        AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND payload_json=?)`)
        .bind(id, ODOO_OPERATIONS_TOPIC, id, payload, receipt.preparedAt, ...guardArgs, id, payload),
      // A missing conditional write aborts the entire batch, including its audit.
      db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM outbox_events o JOIN audit_events a ON a.id=o.id
        AND a.organization_id=o.organization_id AND a.payload_json=o.payload_json WHERE o.id=? AND o.organization_id='org_tngo'
        AND o.topic=? AND o.payload_json=? AND a.action=?) THEN 1 ELSE json_extract('invalid preparation receipt','$') END AS complete`)
        .bind(id, ODOO_OPERATIONS_TOPIC, payload, ODOO_OPERATIONS_ACTION),
    ]);
  } catch {
    await requireCurrentOwner(db, actor);
    const latest = await currentSource(db, input.sourceKind, input.sourceId);
    if (latest.source.version !== input.sourceVersion || latest.source.sha256 !== input.sourceSha256) throw new OdooOperationsError('SOURCE_CHANGED');
    const recovered = await reconcile(); if (recovered) return recovered;
    throw new OdooOperationsError('PREPARATION_UNAVAILABLE', 503);
  }
  return { receipt, replayed: false };
}
