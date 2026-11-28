import { logError } from "../../../../../../lib/server/log";
import { actorUserId } from "../../../../../../lib/server/request";
import {
  socialMutationAuthority,
  socialMutationAssertion,
} from "../../../../../../lib/server/channel-social-mutations";
import { getD1 } from "../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ slug: string }> };
type SocialInput = { provider?: string; label?: string; handle?: string; profileUrl?: string };

const providers = new Set([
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

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  const accountUserId = actorUserId(request);

  try {
    const payload = await readBoundedJson<SocialInput>(request);
    const provider = payload.provider?.trim().toLowerCase() ?? "";
    const label = payload.label?.trim() ?? "";
    const handle = payload.handle?.trim() ?? "";
    const profileUrl = normalizeHttpsUrl(payload.profileUrl);
    if (!providers.has(provider)) {
      throw new BrandStudioInputError(
        "SOCIAL_PROVIDER_INVALID",
        "Choose a supported public profile provider.",
      );
    }
    if (label.length < 3 || label.length > 80) {
      throw new BrandStudioInputError(
        "SOCIAL_LABEL_INVALID",
        "Use a public label between 3 and 80 characters.",
      );
    }
    if (handle.length > 100) {
      throw new BrandStudioInputError("SOCIAL_HANDLE_INVALID", "The public handle is too long.");
    }

    const id = `channel_social_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const db = getD1();
    const mutationToken = crypto.randomUUID();
    const authority = socialMutationAuthority(
      auth.channel.id,
      auth.principal.actor,
      auth.channel.role,
      accountUserId,
    );
    const action = "channel_social_link.submitted";
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action,
      entityType: "channel_social_link",
      entityId: id,
      request,
      payload: { provider, visibility: "pending_review", mutationToken },
      guard: {
        clause:
          "changes()=1 AND EXISTS(SELECT 1 FROM channel_social_links WHERE organization_id='org_tngo' AND channel_id=? AND id=? AND version=1 AND visibility='pending_review' AND created_by=? AND created_at=?)",
        binds: [auth.channel.id, id, auth.principal.actor, now],
      },
    });
    try {
      await db.batch([
        db
          .prepare(
            `
          INSERT INTO channel_social_links
            (id, organization_id, channel_id, provider, label, handle,
             profile_url, visibility, sort_order, version, created_by,
             updated_by, created_at, updated_at)
          SELECT ?, 'org_tngo', ?, ?, ?, ?, ?, 'pending_review', 0, 1, ?, ?, ?, ? WHERE ${authority.clause}
        `,
          )
          .bind(
            id,
            auth.channel.id,
            provider,
            label,
            handle,
            profileUrl,
            auth.principal.actor,
            auth.principal.actor,
            now,
            now,
            ...authority.binds,
          ),
        audit,
        socialMutationAssertion(db, {
          channelId: auth.channel.id,
          actor: auth.principal.actor,
          linkId: id,
          version: 1,
          visibility: "pending_review",
          at: now,
          action,
          mutationToken,
          authority,
        }),
      ]);
    } catch (reason) {
      if (String(reason).toLowerCase().includes("unique")) {
        throw new BrandStudioInputError(
          "SOCIAL_LINK_EXISTS",
          "That public profile is already registered for this channel.",
          409,
        );
      }
      if (
        reason instanceof Error &&
        /malformed JSON|social mutation conflict/i.test(reason.message)
      ) {
        throw new BrandStudioInputError(
          "SOCIAL_VERSION_CONFLICT",
          "Channel access or the saved link changed. Refresh before submitting.",
          409,
        );
      }
      throw reason;
    }
    return Response.json(
      {
        socialLink: {
          id,
          provider,
          label,
          handle,
          profileUrl,
          visibility: "pending_review",
          version: 1,
        },
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.social-links.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

function normalizeHttpsUrl(value: string | undefined) {
  const raw = value?.trim() ?? "";
  if (raw.length < 12 || raw.length > 500) {
    throw new BrandStudioInputError(
      "SOCIAL_URL_INVALID",
      "Enter a valid HTTPS public profile URL.",
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BrandStudioInputError(
      "SOCIAL_URL_INVALID",
      "Enter a valid HTTPS public profile URL.",
    );
  }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) {
    throw new BrandStudioInputError(
      "SOCIAL_URL_INVALID",
      "Enter a public HTTPS profile URL without credentials.",
    );
  }
  url.hash = "";
  return url.toString();
}
