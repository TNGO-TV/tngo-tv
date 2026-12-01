import { env } from "cloudflare:workers";
import { launchManufacturerChannels } from "../../../../../../../lib/domain/manufacturer-channels";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
  writeChannelAudit,
} from "../../../../../../../lib/server/brand-studio";
import { logError, logEvent } from "../../../../../../../lib/server/log";
import { actorUserId } from "../../../../../../../lib/server/request";
import {
  linkZinzan,
  readZinzanLink,
  unlinkZinzan,
  zinzanLinkSettings,
  zinzanOpenFor,
  type ZinzanLinkState,
} from "../../../../../../../lib/server/zinzan/zinzan-link";

// The Zin.Zan tab's link to the brand's store. Logic only: the tab shows nothing until its frames
// are approved. Answers carry a state, never wording.
type RouteContext = { params: Promise<{ slug: string }> };

const foundingChannelIds = new Set(launchManufacturerChannels.map((channel) => channel.id));
const statusOf: Record<ZinzanLinkState["state"], number> = {
  linked: 200,
  unlinked: 200,
  refused: 403,
  conflict: 409,
  unavailable: 503,
};

function answer(result: ZinzanLinkState, request?: Request) {
  if (request && result.state !== "linked" && result.state !== "unlinked")
    logEvent("zinzan.link", { request, status: statusOf[result.state] });
  const body =
    result.state === "linked"
      ? { state: result.state, slug: result.slug }
      : { state: result.state };
  return Response.json(body, {
    status: statusOf[result.state],
    headers: { "cache-control": "no-store" },
  });
}

const bindings = env as unknown as Record<string, unknown>;
const settings = () =>
  zinzanLinkSettings({
    ZINZAN_TANK_URL: bindings.ZINZAN_TANK_URL,
    ZINZAN_TNGO_SERVICE_TOKEN: bindings.ZINZAN_TNGO_SERVICE_TOKEN,
  });
const openToAll = () => bindings.ZINZAN_OPEN_TO_ALL_CHANNELS;
const hidden = () =>
  Response.json({ state: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer");
  if (auth.response) return auth.response;
  if (!zinzanOpenFor(auth.channel, foundingChannelIds, openToAll())) return hidden();
  const configured = settings();
  if (!configured) return answer({ state: "unavailable" });
  return answer(await readZinzanLink(configured, auth.channel));
}

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;
  if (!zinzanOpenFor(auth.channel, foundingChannelIds, openToAll())) return hidden();
  try {
    const payload = await readBoundedJson<{ linkCode?: unknown }>(request, 1024);
    const configured = settings();
    const approvedBy = actorUserId();
    if (!configured || !approvedBy) return answer({ state: "unavailable" });
    const result = await linkZinzan(configured, auth.channel, {
      linkCode: typeof payload.linkCode === "string" ? payload.linkCode : "",
      approvedBy,
      approvedAt: new Date(),
    });
    if (result.state === "linked") {
      await writeChannelAudit({
        actor: auth.principal.actor,
        actorRole: auth.channel.role,
        channelId: auth.channel.id,
        action: "zinzan.channel_linked",
        entityType: "zinzan_binding",
        entityId: result.bindingId,
        request,
      });
    }
    return answer(result, request);
  } catch (reason) {
    logError("zinzan.link", reason, { request });
    return brandStudioError(reason);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;
  if (!zinzanOpenFor(auth.channel, foundingChannelIds, openToAll())) return hidden();
  try {
    const configured = settings();
    const approvedBy = actorUserId();
    if (!configured || !approvedBy) return answer({ state: "unavailable" });
    const result = await unlinkZinzan(configured, auth.channel, {
      approvedBy,
      approvedAt: new Date(),
    });
    if (result.state === "unlinked" && result.released) {
      await writeChannelAudit({
        actor: auth.principal.actor,
        actorRole: auth.channel.role,
        channelId: auth.channel.id,
        action: "zinzan.channel_unlinked",
        entityType: "zinzan_binding",
        entityId: auth.channel.id,
        request,
      });
    }
    return answer(result, request);
  } catch (reason) {
    logError("zinzan.link", reason, { request });
    return brandStudioError(reason);
  }
}
