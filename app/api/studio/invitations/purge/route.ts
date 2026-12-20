import { env } from "cloudflare:workers";
import {
  completeTriggerAccountErasure,
  type TriggerWebEnvironment,
} from "../../../../../lib/server/trigger-web-auth";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { runAccountPurgeBatch } from "../../../../../lib/server/account-deletion";
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const settings = env as TriggerWebEnvironment;
  if (!settings.TRIGGER_ACCOUNT_ADMIN)
    return Response.json({ error: "TRIGGER_DELETION_NOT_CONFIGURED" }, { status: 503 });
  return Response.json(
    await runAccountPurgeBatch(getD1(), (id) => completeTriggerAccountErasure(settings, id)),
    { headers: { "cache-control": "private, no-store" } },
  );
}
