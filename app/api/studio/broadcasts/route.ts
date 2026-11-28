import { getD1 } from "../../../../db";
import {
  validateBroadcastDestination,
  assertDestinationPolicy,
  validateOfficialSocialProfile,
} from "../../../../lib/domain/broadcast-control";
import { channelAuditStatement, readBoundedJson } from "../../../../lib/server/brand-studio";
import {
  channelSecretInsertStatement,
  prepareChannelSecret,
} from "../../../../lib/server/channel-secret-store";
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { sha256Hex } from "../../../../lib/server/crypto";

type Input = {
  action?: "initialize_profiles" | "update_profile" | "create_destination" | "create_event";
  provider?: string;
  name?: string;
  url?: string;
  streamKey?: string;
  profileId?: string;
  profileUrl?: string;
  visibility?: "public" | "hidden";
  version?: number;
  title?: string;
  sourceType?: "live_encoder" | "prerecorded_programme";
  programmeId?: string;
  scheduledFor?: string;
  contentPolicy?: "general" | "firearm_handling";
  destinationIds?: string[];
  policyAcknowledged?: boolean;
  idempotencyKey?: string;
};

async function platformChannel() {
  return getD1()
    .prepare(
      `SELECT id FROM channels WHERE organization_id='org_tngo' AND id='channel_tngo_originals' AND slug='tngo-originals' AND channel_type='platform' LIMIT 1`,
    )
    .first<{ id: string }>();
}

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const channel = await platformChannel();
  if (!channel)
    return apiError(
      "BROADCAST_PLATFORM_CHANNEL_REQUIRED",
      "Run the existing TNGO Studio bootstrap first.",
      409,
    );
  const db = getD1();
  const [profiles, destinations, events, programmes] = await Promise.all([
    db
      .prepare(
        `SELECT id,provider,label,handle,profile_url AS profileUrl,visibility,version FROM channel_social_links WHERE organization_id='org_tngo' AND channel_id=? ORDER BY sort_order,provider`,
      )
      .bind(channel.id)
      .all(),
    db
      .prepare(
        `SELECT id,provider,name,rtmps_url_redacted AS endpoint,status,policy_acknowledged AS policyAcknowledged,version FROM broadcast_destinations WHERE organization_id='org_tngo' AND channel_id=? ORDER BY provider`,
      )
      .bind(channel.id)
      .all(),
    db
      .prepare(
        `SELECT id,title,source_type AS sourceType,programme_id AS programmeId,scheduled_for AS scheduledFor,content_policy AS contentPolicy,status,playout_ready AS playoutReady,destination_ids_json AS destinationIdsJson,version,
      EXISTS(SELECT 1 FROM broadcast_capture_sessions capture WHERE capture.event_id=broadcast_events.id AND capture.start_claim_key=broadcast_events.active_operation_key AND capture.status IN ('reserved','capturing','interrupted')) AS captureQueued
      FROM broadcast_events WHERE organization_id='org_tngo' AND channel_id=? ORDER BY created_at DESC LIMIT 30`,
      )
      .bind(channel.id)
      .all(),
    db
      .prepare(
        `SELECT id,title,status FROM programmes WHERE organization_id='org_tngo' AND channel_id=? ORDER BY updated_at DESC LIMIT 100`,
      )
      .bind(channel.id)
      .all(),
  ]);
  return Response.json(
    {
      profiles: profiles.results,
      destinations: destinations.results,
      events: events.results.map((event) => ({
        ...event,
        destinationIds: JSON.parse(String(event.destinationIdsJson)),
        destinationIdsJson: undefined,
      })),
      programmes: programmes.results,
      executor: {
        prerecordedPlayoutConfigured: false,
        reason: "A separately approved cloud real-time playout executor is required.",
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const channel = await platformChannel();
  if (!channel)
    return apiError(
      "BROADCAST_PLATFORM_CHANNEL_REQUIRED",
      "Run the existing TNGO Studio bootstrap first.",
      409,
    );
  try {
    const input = await readBoundedJson<Input>(request);
    assertExactInput(input);
    if (input.action === "initialize_profiles")
      return await initializeProfiles(request, auth.actor, channel.id);
    if (input.action === "update_profile")
      return await updateProfile(request, auth.actor, channel.id, input);
    if (input.action === "create_destination")
      return await createDestination(request, auth.actor, channel.id, input);
    if (input.action === "create_event")
      return await createEvent(request, auth.actor, channel.id, input);
    return apiError("BROADCAST_ACTION_INVALID", "Choose a supported Broadcast Studio action.", 400);
  } catch (reason) {
    const code = reason instanceof Error ? reason.message : "BROADCAST_REQUEST_FAILED";
    return apiError(
      code,
      broadcastMessage(code),
      code.includes("STALE") || code.includes("EXISTS") ? 409 : 400,
    );
  }
}

function assertExactInput(input: Input) {
  const fields: Record<string, Set<string>> = {
    initialize_profiles: new Set(["action"]),
    update_profile: new Set(["action", "profileId", "profileUrl", "visibility", "version"]),
    create_destination: new Set([
      "action",
      "provider",
      "name",
      "url",
      "streamKey",
      "policyAcknowledged",
    ]),
    create_event: new Set([
      "action",
      "title",
      "sourceType",
      "programmeId",
      "scheduledFor",
      "contentPolicy",
      "destinationIds",
      "policyAcknowledged",
      "idempotencyKey",
    ]),
  };
  const allowed = fields[input.action ?? ""];
  if (!allowed || Object.keys(input).some((key) => !allowed.has(key)))
    throw new Error("BROADCAST_ACTION_INVALID");
}

async function initializeProfiles(request: Request, actor: string, channelId: string) {
  const db = getD1(),
    now = new Date().toISOString();
  const profiles = [
    ["youtube", "YouTube", "@tngotv", "https://www.youtube.com/@tngotv", 0],
    ["instagram", "Instagram", "@tngo.tv", "https://www.instagram.com/tngo.tv", 1],
    ["x", "X", "@officialtngo", "https://x.com/officialtngo", 2],
    ["facebook", "Facebook", "@tngotv", "https://www.facebook.com/tngotv", 3],
  ] as const;
  const statements = profiles.map(([provider, label, handle, url, order]) =>
    db
      .prepare(
        `INSERT INTO channel_social_links (id,organization_id,channel_id,provider,label,handle,profile_url,visibility,sort_order,version,created_by,updated_by,created_at,updated_at) SELECT ?,'org_tngo',?,?,?,?,?,'public',?,1,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM channel_social_links WHERE organization_id='org_tngo' AND channel_id=? AND provider=?)`,
      )
      .bind(
        `channel_social_${crypto.randomUUID()}`,
        channelId,
        provider,
        label,
        handle,
        url,
        order,
        actor,
        actor,
        now,
        now,
        channelId,
        provider,
      ),
  );
  for (const [provider, , , url] of profiles) validateOfficialSocialProfile(provider, url);
  statements.push(
    await channelAuditStatement(db, {
      actor,
      actorRole: "owner",
      channelId,
      action: "broadcast.profiles_initialized",
      entityType: "channel",
      entityId: channelId,
      request,
      payload: { providers: ["youtube", "instagram", "x", "facebook"], preservesExisting: true },
    }),
  );
  await db.batch(statements);
  return Response.json(
    { initialized: true, repeatedSafely: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function updateProfile(request: Request, actor: string, channelId: string, input: Input) {
  if (
    !input.profileId ||
    !Number.isSafeInteger(input.version) ||
    !new Set(["public", "hidden"]).has(input.visibility ?? "")
  )
    throw new Error("TNGO_SOCIAL_UPDATE_INVALID");
  const db = getD1();
  const current = await db
    .prepare(
      `SELECT provider FROM channel_social_links WHERE id=? AND organization_id='org_tngo' AND channel_id=? LIMIT 1`,
    )
    .bind(input.profileId, channelId)
    .first<{ provider: string }>();
  if (!current) throw new Error("TNGO_SOCIAL_NOT_FOUND");
  const profileUrl = validateOfficialSocialProfile(current.provider, input.profileUrl ?? "");
  const now = new Date().toISOString();
  const results = await db.batch([
    db
      .prepare(
        `UPDATE channel_social_links SET profile_url=?,visibility=?,version=version+1,updated_by=?,updated_at=? WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND version=?`,
      )
      .bind(profileUrl, input.visibility, actor, now, input.profileId, channelId, input.version),
    await channelAuditStatement(db, {
      actor,
      actorRole: "owner",
      channelId,
      action: "broadcast.profile_updated",
      entityType: "channel_social_link",
      entityId: input.profileId,
      request,
      payload: { provider: current.provider, visibility: input.visibility },
    }),
  ]);
  if (Number(results[0].meta.changes) !== 1) throw new Error("TNGO_SOCIAL_STALE");
  return Response.json(
    {
      profile: {
        id: input.profileId,
        provider: current.provider,
        profileUrl,
        visibility: input.visibility,
        version: Number(input.version) + 1,
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function createDestination(request: Request, actor: string, channelId: string, input: Input) {
  const provider = input.provider?.toLowerCase() ?? "";
  if (!new Set(["youtube", "instagram", "x"]).has(provider))
    throw new Error("BROADCAST_PROVIDER_INVALID");
  if (provider !== "youtube") throw new Error("BROADCAST_PROVIDER_ENDPOINT_UNAVAILABLE");
  const url = validateBroadcastDestination(provider, input.url ?? "");
  assertDestinationPolicy(provider, "general", input.policyAcknowledged === true);
  const streamKey = input.streamKey?.trim() ?? "";
  if (streamKey.length < 8 || streamKey.length > 500)
    throw new Error("BROADCAST_STREAM_KEY_INVALID");
  const id = `broadcast_destination_${crypto.randomUUID()}`,
    now = new Date().toISOString();
  const secret = await prepareChannelSecret({
    actor,
    channelId,
    subjectType: "distribution_destination",
    subjectId: id,
    purpose: "rtmp_stream_key",
    provider,
    value: { url, streamKey },
  });
  const db = getD1();
  await db.batch([
    db
      .prepare(
        `INSERT INTO broadcast_secret_subjects (id,organization_id,channel_id,subject_type,purpose,created_by,created_at) VALUES (?,'org_tngo',?,'distribution_destination','rtmp_stream_key',?,?)`,
      )
      .bind(id, channelId, actor, now),
    channelSecretInsertStatement(db, secret),
    db
      .prepare(
        `INSERT INTO broadcast_destinations (id,organization_id,channel_id,provider,name,rtmps_url_redacted,secret_id,secret_version,status,policy_acknowledged,configuration_version,version,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo',?,?,?,?,?,?,'disabled',1,1,1,?,?,?,?)`,
      )
      .bind(
        id,
        channelId,
        provider,
        (input.name?.trim() || provider).slice(0, 100),
        `rtmps://${new URL(url).hostname}/…`,
        secret.id,
        secret.secretVersion,
        actor,
        actor,
        now,
        now,
      ),
    await channelAuditStatement(db, {
      actor,
      actorRole: "owner",
      channelId,
      action: "broadcast.destination_created",
      entityType: "broadcast_destination",
      entityId: id,
      request,
      payload: { provider, enabled: false },
    }),
  ]);
  return Response.json(
    { destination: { id, provider, status: "disabled", version: 1 } },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}

async function createEvent(request: Request, actor: string, channelId: string, input: Input) {
  const title = input.title?.trim() ?? "",
    sourceType = input.sourceType;
  const destinationIds = [...new Set(input.destinationIds ?? [])].sort();
  if (
    title.length < 4 ||
    title.length > 160 ||
    !new Set(["live_encoder", "prerecorded_programme"]).has(sourceType ?? "") ||
    destinationIds.length < 1 ||
    destinationIds.length > 6 ||
    destinationIds.some((id) => !/^broadcast_destination_[a-f0-9-]{20,80}$/i.test(id))
  )
    throw new Error("BROADCAST_EVENT_INVALID");
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(input.idempotencyKey ?? ""))
    throw new Error("BROADCAST_IDEMPOTENCY_KEY_REQUIRED");
  if (sourceType === "prerecorded_programme" && !input.programmeId)
    throw new Error("BROADCAST_PROGRAMME_REQUIRED");
  if (
    sourceType === "prerecorded_programme" &&
    (!input.scheduledFor ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
        input.scheduledFor,
      ) ||
      Number.isNaN(new Date(input.scheduledFor).getTime()))
  )
    throw new Error("BROADCAST_SCHEDULE_INVALID");
  const contentPolicy = input.contentPolicy as "general" | "firearm_handling";
  if (!new Set(["general", "firearm_handling"]).has(contentPolicy ?? ""))
    throw new Error("BROADCAST_POLICY_INVALID");
  const db = getD1();
  if (sourceType === "prerecorded_programme") {
    const programme = await db
      .prepare(
        `SELECT 1 AS found FROM programmes p WHERE p.id=? AND p.organization_id='org_tngo' AND p.channel_id=? AND p.rights_confirmed=1 AND EXISTS (SELECT 1 FROM media_uploads u JOIN media_assets a ON a.id=u.asset_id AND a.organization_id=u.organization_id WHERE u.programme_id=p.id AND u.organization_id=p.organization_id AND u.channel_id=p.channel_id AND u.status='complete' AND u.rights_confirmed=1 AND u.music_rights_status IN ('none','owned','licensed') AND a.status='ready' AND a.stream_access_policy='signed_required') LIMIT 1`,
      )
      .bind(input.programmeId, channelId)
      .first();
    if (!programme) throw new Error("BROADCAST_PROGRAMME_INVALID");
  }
  const rows = await db
    .prepare(
      `SELECT id,provider,policy_acknowledged AS acknowledged,configuration_version AS configurationVersion,secret_id AS secretId,secret_version AS secretVersion FROM broadcast_destinations WHERE organization_id='org_tngo' AND channel_id=? AND status='disabled' AND active_operation_key IS NULL AND id IN (${destinationIds.map(() => "?").join(",")}) ORDER BY id`,
    )
    .bind(channelId, ...destinationIds)
    .all<{
      id: string;
      provider: string;
      acknowledged: number;
      configurationVersion: number;
      secretId: string;
      secretVersion: number;
    }>();
  if (rows.results.length !== destinationIds.length)
    throw new Error("BROADCAST_DESTINATION_INVALID");
  for (const row of rows.results)
    assertDestinationPolicy(
      row.provider,
      contentPolicy,
      Boolean(row.acknowledged) && input.policyAcknowledged === true,
    );
  const canonical = {
    title,
    sourceType,
    programmeId: input.programmeId || null,
    scheduledFor: input.scheduledFor || null,
    contentPolicy,
    destinationIds,
    destinationVersions: rows.results.map((row) => [
      row.id,
      row.configurationVersion,
      row.secretVersion,
    ]),
  };
  const requestHash = await sha256Hex(JSON.stringify(canonical));
  const existing = await db
    .prepare(
      `SELECT id,status,version,create_request_sha256 AS requestHash FROM broadcast_events WHERE organization_id='org_tngo' AND created_by=? AND create_idempotency_key=? LIMIT 1`,
    )
    .bind(actor, input.idempotencyKey)
    .first<{ id: string; status: string; version: number; requestHash: string }>();
  if (existing) {
    if (existing.requestHash !== requestHash) throw new Error("BROADCAST_IDEMPOTENCY_CONFLICT");
    return Response.json(
      {
        event: { id: existing.id, status: existing.status, version: existing.version },
        replayed: true,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  const id = `broadcast_event_${crypto.randomUUID()}`,
    now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO broadcast_events (id,organization_id,channel_id,title,source_type,programme_id,scheduled_for,content_policy,status,playout_ready,destination_ids_json,create_idempotency_key,create_request_sha256,version,created_by,updated_by,created_at,updated_at) VALUES (?,'org_tngo',?,?,?,?,?,?,'draft',0,?,?,?,1,?,?,?,?)`,
      )
      .bind(
        id,
        channelId,
        title,
        sourceType,
        input.programmeId || null,
        input.scheduledFor || null,
        contentPolicy,
        JSON.stringify(destinationIds),
        input.idempotencyKey,
        requestHash,
        actor,
        actor,
        now,
        now,
      ),
    ...rows.results.map((row) =>
      db
        .prepare(
          `INSERT INTO broadcast_event_destinations (event_id,destination_id,destination_version,secret_id,secret_version,status,version,updated_at) VALUES (?,?,?,?,?,'disabled',1,?)`,
        )
        .bind(id, row.id, row.configurationVersion, row.secretId, row.secretVersion, now),
    ),
    await channelAuditStatement(db, {
      actor,
      actorRole: "owner",
      channelId,
      action: "broadcast.event_created",
      entityType: "broadcast_event",
      entityId: id,
      request,
      payload: { sourceType, contentPolicy, destinationIds, automaticStart: false },
    }),
  ]);
  return Response.json(
    { event: { id, status: "draft", version: 1, playoutReady: false } },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}

function broadcastMessage(code: string) {
  const messages: Record<string, string> = {
    YOUTUBE_FIREARM_LIVE_BLOCKED:
      "YouTube cannot be selected for a live programme showing firearm handling.",
    BROADCAST_PLAYOUT_EXECUTOR_REQUIRED:
      "Scheduled programmes require an approved cloud real-time playout executor.",
    BROADCAST_PROVIDER_ENDPOINT_UNAVAILABLE:
      "Instagram and X ingest remain unavailable until their account-issued endpoint patterns are verified.",
    BROADCAST_DESTINATION_URL_INVALID:
      "Use the provider's verified RTMPS ingest host without credentials or query tokens.",
    BROADCAST_POLICY_ACKNOWLEDGEMENT_REQUIRED: "Acknowledge the selected destination policies.",
  };
  return messages[code] ?? "Broadcast Studio could not complete that request.";
}
