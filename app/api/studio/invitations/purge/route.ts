import { env } from "cloudflare:workers";
import {
  completeTriggerAccountErasure,
  type TriggerWebEnvironment,
} from "../../../../../lib/server/trigger-web-auth";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { runAccountPurgeBatch } from "../../../../../lib/server/account-deletion";
import {
  createExternalErasureHooks,
  type ExternalErasureEnvironment,
} from "../../../../../lib/server/account-redaction";

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const settings = env as TriggerWebEnvironment & ExternalErasureEnvironment;
  const hooks = createExternalErasureHooks(settings);
  const issuerAdapter = settings.TRIGGER_ACCOUNT_ADMIN
    ? (id: string) => completeTriggerAccountErasure(settings, id)
    : null;
  // W01: Always run already-acknowledged due purges regardless of whether TRIGGER_ACCOUNT_ADMIN is bound.
  return Response.json(await runAccountPurgeBatch(getD1(), issuerAdapter, undefined, hooks), {
    headers: { "cache-control": "private, no-store" },
  });
}
