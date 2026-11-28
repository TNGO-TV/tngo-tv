import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { brandStudioError, readBoundedJson } from "../../../../../lib/server/brand-studio";
import { importInvitationInvites } from "../../../../../lib/server/invitation-delivery";
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readBoundedJson<{ csv?: unknown; commit?: boolean }>(request, 600000);
    const rows = await importInvitationInvites(
      getD1(),
      typeof body.csv === "string" ? body.csv : "",
      auth.actor,
      body.commit === true,
    );
    return Response.json(
      { rows, queued: body.commit === true },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.invitations.import-post", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
