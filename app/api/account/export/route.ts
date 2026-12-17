import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError } from "../../../../lib/server/request";
import { invitationRateLimit } from "../../../../lib/server/invitations";
import { streamAccountJson } from "../../../../lib/server/account-export";
import { accountJsonZipStream } from "../../../../lib/domain/account-zip";
export async function GET(request?: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  try {
    await invitationRateLimit(getD1(), `export:${user.accountUserId}`, 2);
    const zip = accountJsonZipStream(streamAccountJson(getD1(), user));
    return new Response(zip, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="tngo-account.zip"',
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.account.export", error, { request, status: 503 });
    return apiError("EXPORT_UNAVAILABLE", "Your download is unavailable. Please try again.", 503);
  }
}
