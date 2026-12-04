import { logError } from "../../../lib/server/log";
import { getCustomerContext } from "../../../lib/server/customer-context";
import { getD1 } from "../../../db";
import {
  invitationTokenHash,
  invitationInviteCookie,
  findInvitationInvite,
  invitationRateLimit,
} from "../../../lib/server/invitations";
import { readBoundedJson, brandStudioError } from "../../../lib/server/brand-studio";
import { sha256Hex } from "../../../lib/server/crypto";
import { apiError, requireSameOrigin } from "../../../lib/server/request";
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  try {
    const db = getD1();
    await invitationRateLimit(
      db,
      `invite:ip:${await sha256Hex(request.headers.get("cf-connecting-ip") ?? "unknown")}`,
      30,
    );
    const payload = await readBoundedJson<{ token?: unknown }>(request, 2048);
    const hash = await invitationTokenHash(payload.token);
    if (!(await findInvitationInvite(db, hash)))
      return apiError("INVITATION_UNAVAILABLE", "This invitation is unavailable.", 410);
    return Response.json(
      {
        next: getCustomerContext()?.user
          ? "/invite/accept"
          : "/sign-up?return_to=%2Finvite%2Faccept",
      },
      {
        headers: {
          "set-cookie": invitationInviteCookie(hash, new URL(request.url).protocol === "https:"),
          "cache-control": "private, no-store",
          "referrer-policy": "no-referrer",
        },
      },
    );
  } catch (error) {
    const response = brandStudioError(error);
    if (
      response.status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.invitation.lookup", error, { request, status: response.status });
    return response;
  }
}
