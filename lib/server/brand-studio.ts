import { ownerIdentityAllowed } from "./customer-context";
import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { apiError, actorEmail, actorUserId, requireSameOrigin, requestId } from "./request";

export type BrandStudioRole = "owner" | "brand_admin" | "brand_editor" | "brand_viewer";

export type BrandStudioChannel = {
  id: string;
  slug: string;
  name: string;
  channelType: string;
  verificationStatus: string;
  publishingStatus: string;
  trustedPublisher?: number;
  zinzanEnabled?: number;
  role: BrandStudioRole;
};

export type BrandStudioPrincipal = {
  actor: string;
  organizationId: "org_tngo";
  isOwner: boolean;
  channels: BrandStudioChannel[];
};

const roleWeight: Record<BrandStudioRole, number> = {
  brand_viewer: 1,
  brand_editor: 2,
  brand_admin: 3,
  owner: 4,
};

export function brandChannelAccessById(
  principal: BrandStudioPrincipal,
  channelId: string,
  minimumRole: BrandStudioRole = "brand_viewer",
) {
  const channel = principal.channels.find((candidate) => candidate.id === channelId);
  if (!channel || roleWeight[channel.role] < roleWeight[minimumRole]) return null;
  return channel;
}

export async function requireBrandMediaUpload(
  request: Request,
  uploadId: string,
  minimumRole: BrandStudioRole = "brand_editor",
  options: { sameOrigin?: boolean } = {},
) {
  const auth = await requireBrandStudio(request, options);
  if (auth.response) {
    return { principal: null, channel: null, response: auth.response } as const;
  }
  if (!/^upload_[a-f0-9-]{20,80}$/i.test(uploadId)) {
    return {
      principal: null,
      channel: null,
      response: apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404),
    } as const;
  }

  const upload = await getD1()
    .prepare(
      `
      SELECT channel_id AS channelId, initiated_by AS initiatedBy
      FROM media_uploads
      WHERE id = ? AND organization_id = 'org_tngo'
      LIMIT 1
    `,
    )
    .bind(uploadId)
    .first<{ channelId: string; initiatedBy: string }>();
  const channel = upload
    ? brandChannelAccessById(auth.principal, upload.channelId, minimumRole)
    : null;
  const editorOwnsUpload =
    channel?.role !== "brand_editor" || upload?.initiatedBy === auth.principal.actor;
  if (!upload || !channel || !editorOwnsUpload) {
    return {
      principal: null,
      channel: null,
      response: apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404),
    } as const;
  }

  return { principal: auth.principal, channel, response: null } as const;
}

export async function brandStudioAccessForEmail(
  email: string,
  accountUserId = "",
): Promise<BrandStudioPrincipal | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!accountUserId) return null;
  const actor = normalizedEmail || accountUserId;

  const db = getD1();
  const owner = ownerIdentityAllowed(normalizedEmail, accountUserId)
    ? await db
        .prepare(
          `
      SELECT 1 AS allowed
      FROM organization_memberships
      WHERE organization_id = 'org_tngo' AND account_user_id = ?
        AND status = 'active' AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `,
        )
        .bind(accountUserId)
        .first<{ allowed: number }>()
    : null;

  let channels: BrandStudioChannel[];
  if (owner) {
    const rows = await db
      .prepare(
        `
          SELECT c.id, c.slug, c.name, c.channel_type AS channelType,
                 c.verification_status AS verificationStatus,
                 c.publishing_status AS publishingStatus, c.trusted_publisher AS trustedPublisher,
                 c.zinzan_enabled AS zinzanEnabled
          FROM channels c
          JOIN channel_studio_workspaces workspace
            ON workspace.channel_id = c.id
           AND workspace.organization_id = c.organization_id
           AND workspace.status = 'active'
          WHERE c.organization_id = 'org_tngo'
          ORDER BY c.name ASC
        `,
      )
      .all<{
        id: string;
        slug: string;
        name: string;
        channelType: string;
        verificationStatus: string;
        publishingStatus: string;
      }>();
    channels = rows.results.map((row) => ({ ...row, role: "owner" }));
  } else if (accountUserId) {
    const rows = await db
      .prepare(
        `
          SELECT c.id, c.slug, c.name, c.channel_type AS channelType,
                 c.verification_status AS verificationStatus,
                 c.publishing_status AS publishingStatus, c.trusted_publisher AS trustedPublisher,
                 c.zinzan_enabled AS zinzanEnabled, cm.role
          FROM channel_memberships cm
          JOIN channels c
            ON c.id = cm.channel_id
           AND c.organization_id = cm.organization_id
          JOIN channel_studio_workspaces workspace
            ON workspace.channel_id = c.id
           AND workspace.organization_id = c.organization_id
           AND workspace.status = 'active'
          WHERE cm.organization_id = 'org_tngo'
            AND cm.account_user_id = ?
            AND cm.status = 'active'
          ORDER BY c.name ASC
        `,
      )
      .bind(accountUserId)
      .all<{
        id: string;
        slug: string;
        name: string;
        channelType: string;
        verificationStatus: string;
        publishingStatus: string;
        role: Exclude<BrandStudioRole, "owner">;
      }>();
    channels = rows.results.map((row) => ({ ...row, role: row.role }));
  } else {
    channels = [];
  }

  if (!owner && channels.length === 0) return null;

  return {
    actor,
    organizationId: "org_tngo",
    isOwner: Boolean(owner),
    channels,
  };
}

export async function requireBrandStudio(request: Request, options: { sameOrigin?: boolean } = {}) {
  if (options.sameOrigin) {
    const originError = requireSameOrigin(request);
    if (originError) return { principal: null, response: originError } as const;
  }

  const actor = actorEmail();
  if (!actorUserId()) {
    return {
      principal: null,
      response: apiError(
        "CHANNEL_STUDIO_AUTHENTICATION_REQUIRED",
        "Sign in to open Channel Studio.",
        401,
      ),
    } as const;
  }

  const principal = await brandStudioAccessForEmail(actor, actorUserId());
  if (!principal) {
    return {
      principal: null,
      response: apiError(
        "CHANNEL_STUDIO_ACCESS_REQUIRED",
        "This account has not been activated for a TNGO channel workspace.",
        403,
      ),
    } as const;
  }

  return { principal, response: null } as const;
}

export async function requireBrandChannel(
  request: Request,
  channelSlug: string,
  minimumRole: BrandStudioRole = "brand_viewer",
  options: { sameOrigin?: boolean } = {},
) {
  const auth = await requireBrandStudio(request, options);
  if (auth.response) return { principal: null, channel: null, response: auth.response } as const;

  const channel = auth.principal.channels.find((candidate) => candidate.slug === channelSlug);
  if (!channel) {
    return {
      principal: null,
      channel: null,
      response: apiError("CHANNEL_FORBIDDEN", "This channel is outside your access scope.", 403),
    } as const;
  }

  if (!brandChannelAccessById(auth.principal, channel.id, minimumRole)) {
    return {
      principal: null,
      channel: null,
      response: apiError(
        "CHANNEL_ROLE_REQUIRED",
        "Your channel role cannot perform this action.",
        403,
      ),
    } as const;
  }

  return { principal: auth.principal, channel, response: null } as const;
}

export async function readBoundedJson<T>(request: Request, maxBytes = 24 * 1024): Promise<T> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new BrandStudioInputError("REQUEST_TOO_LARGE", "The request is too large.", 413);
  }

  if (!request.body) throw new BrandStudioInputError("JSON_REQUIRED", "A JSON body is required.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new BrandStudioInputError("REQUEST_TOO_LARGE", "The request is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw new BrandStudioInputError("INVALID_JSON", "The request body is not valid JSON.");
  }
}

export class BrandStudioInputError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export function brandStudioError(reason: unknown) {
  if (reason instanceof BrandStudioInputError) {
    return apiError(reason.code, reason.message, reason.status);
  }
  return apiError(
    "CHANNEL_STUDIO_REQUEST_FAILED",
    "Channel Studio could not complete the request.",
    500,
  );
}

type ChannelAuditInput = {
  actor: string;
  channelId: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole?: BrandStudioRole;
  request: Request;
  payload?: Record<string, unknown>;
  guard?: {
    clause: string;
    binds: Array<string | number | null>;
  };
};

export async function channelAuditStatement(db: D1Database, input: ChannelAuditInput) {
  const now = new Date().toISOString();
  const payloadJson = JSON.stringify(input.payload ?? {});
  const payloadSha256 = await sha256Hex(payloadJson);
  const guardClause = input.guard ? ` WHERE ${input.guard.clause}` : "";
  const contextAccountId = typeof actorUserId === "function" ? actorUserId() : "";
  const resolvedActor = input.actor.trim() || contextAccountId;
  const resolvedAccountId =
    contextAccountId || (/^(?:clerk:|trigger:)/.test(resolvedActor) ? resolvedActor : null);
  const statement = db
    .prepare(
      `
      INSERT INTO channel_audit_events
        (id, organization_id, channel_id, actor_email, actor_role, action,
         entity_type, entity_id, request_id, payload_json, payload_sha256,
         occurred_at, created_at, actor_account_user_id)
      SELECT ?, 'org_tngo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${guardClause}
    `,
    )
    .bind(
      `channel_audit_${crypto.randomUUID()}`,
      input.channelId,
      resolvedActor,
      input.actorRole ?? "brand_viewer",
      input.action,
      input.entityType,
      input.entityId,
      requestId(input.request),
      payloadJson,
      payloadSha256,
      now,
      now,
      resolvedAccountId,
      ...(input.guard?.binds ?? []),
    );
  return statement;
}

export async function writeChannelAudit(input: ChannelAuditInput) {
  await (await channelAuditStatement(getD1(), input)).run();
}
