import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import {
  CHANNEL_STUDIO_TYPES,
  type ChannelStudioType,
} from "../../../../lib/domain/channel-studio";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const channelTypes = new Set<string>(CHANNEL_STUDIO_TYPES);

type CreateWorkspaceRequest = {
  name?: string;
  slug?: string;
  description?: string;
  channelType?: string;
};

function normalizeSlug(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function inputError(code: string, message: string, status = 400) {
  return apiError(code, message, status);
}

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const workspaces = await getD1()
    .prepare(
      `
      SELECT channel.id, channel.slug, channel.name, channel.description,
             channel.channel_type AS channelType,
             channel.verification_status AS verificationStatus,
             channel.publishing_status AS publishingStatus,
             workspace.status AS workspaceStatus,
             workspace.template_key AS templateKey,
             workspace.template_version AS templateVersion,
             workspace.terms_version AS termsVersion,
             workspace.version
      FROM channel_studio_workspaces workspace
      JOIN channels channel
        ON channel.id = workspace.channel_id
       AND channel.organization_id = workspace.organization_id
      WHERE workspace.organization_id = ?
      ORDER BY channel.name ASC
    `,
    )
    .bind(auth.organizationId)
    .all();

  return Response.json(
    { workspaces: workspaces.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  let payload: CreateWorkspaceRequest;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 16 * 1024) {
      return inputError("CHANNEL_WORKSPACE_BODY_TOO_LARGE", "Channel details are too large.", 413);
    }
    payload = (await request.json()) as CreateWorkspaceRequest;
  } catch {
    return inputError("CHANNEL_WORKSPACE_JSON_INVALID", "Send valid channel details.");
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return inputError("CHANNEL_WORKSPACE_JSON_INVALID", "Send channel details as a JSON object.");
  }

  const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ") : "";
  const slug = normalizeSlug(payload.slug || name);
  const description = typeof payload.description === "string" ? payload.description.trim() : "";
  const channelType = typeof payload.channelType === "string" ? payload.channelType.trim() : "";

  if (name.length < 2 || name.length > 100) {
    return inputError("CHANNEL_NAME_INVALID", "Enter a channel name between 2 and 100 characters.");
  }
  if (slug.length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return inputError("CHANNEL_SLUG_INVALID", "Enter a simple channel URL slug.");
  }
  if (description.length > 600) {
    return inputError(
      "CHANNEL_DESCRIPTION_INVALID",
      "Keep the channel description under 600 characters.",
    );
  }
  if (!channelTypes.has(channelType)) {
    return inputError(
      "CHANNEL_TYPE_INVALID",
      "Choose Brand, Creator, Range, Instructor or Business.",
    );
  }

  const db = getD1();
  const existing = await db
    .prepare(
      `
      SELECT id FROM channels
      WHERE organization_id = ? AND slug = ?
      LIMIT 1
    `,
    )
    .bind(auth.organizationId, slug)
    .first();
  if (existing) {
    return inputError("CHANNEL_SLUG_EXISTS", "That channel URL is already in use.", 409);
  }

  const type = channelType as ChannelStudioType;
  const channelId = `channel_${type}_${crypto.randomUUID()}`;
  const termsVersion =
    type === "manufacturer" ? "manufacturer_media_terms_v1" : "channel_media_terms_v1";
  const now = new Date().toISOString();
  const auditPayload = JSON.stringify({
    channelId,
    slug,
    name,
    channelType: type,
    workspaceStatus: "active",
    templateKey: "standard_channel_v1",
    templateVersion: 1,
    termsVersion,
  });
  const auditHash = await sha256Hex(auditPayload);

  try {
    const results = await db.batch([
      db
        .prepare(
          `
          INSERT INTO channels
            (id, organization_id, slug, name, description, channel_type,
             verification_status, publishing_status, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'pending', 'draft', 1, ?, ?)
        `,
        )
        .bind(channelId, auth.organizationId, slug, name, description, type, now, now),
      db
        .prepare(
          `
          INSERT INTO channel_studio_workspaces
            (channel_id, organization_id, status, template_key, template_version,
             terms_version, created_by, updated_by, version, created_at, updated_at)
          VALUES (?, ?, 'active', 'standard_channel_v1', 1, ?, ?, ?, 1, ?, ?)
        `,
        )
        .bind(channelId, auth.organizationId, termsVersion, auth.actor, auth.actor, now, now),
      db
        .prepare(
          `
          INSERT INTO channel_audit_events
            (id, organization_id, channel_id, actor_email, actor_role,
             action, entity_type, entity_id, request_id, payload_json,
             payload_sha256, occurred_at, created_at)
          VALUES (?, ?, ?, ?, 'owner', 'channel_studio.workspace_created',
                  'channel_studio_workspace', ?, ?, ?, ?, ?, ?)
        `,
        )
        .bind(
          `channel_audit_${crypto.randomUUID()}`,
          auth.organizationId,
          channelId,
          auth.actor,
          channelId,
          requestId(request),
          auditPayload,
          auditHash,
          now,
          now,
        ),
    ]);
    if (!results.every((result) => result.success)) {
      throw new Error("Channel workspace creation was not committed.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|slug/i.test(message)) {
      return inputError("CHANNEL_SLUG_EXISTS", "That channel URL is already in use.", 409);
    }
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.channel-workspaces.post", error, { request, status: 500 });
    return apiError(
      "CHANNEL_WORKSPACE_CREATE_FAILED",
      "The channel workspace could not be created safely.",
      500,
    );
  }

  return Response.json(
    {
      workspace: {
        id: channelId,
        slug,
        name,
        description,
        channelType: type,
        verificationStatus: "pending",
        publishingStatus: "draft",
        workspaceStatus: "active",
        templateKey: "standard_channel_v1",
        templateVersion: 1,
        termsVersion,
      },
    },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
