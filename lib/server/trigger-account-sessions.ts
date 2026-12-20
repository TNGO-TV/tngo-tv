import { env } from "cloudflare:workers";
import { getCustomerContext } from "./customer-context";
import { accountRequestScope, accountScopeMatches } from "./account-scope";
import { requireSameOrigin } from "./request";
import { logError } from "./log";
import {
  clearTriggerCookies,
  forgetTriggerWebSession,
  triggerAccountAccessToken,
  type TriggerWebEnvironment,
} from "./trigger-web-auth";
import {
  requestTriggerAccountApi,
  verifiedTriggerSessions,
  verifiedTriggerRevocation,
  TriggerAccountApiError,
  triggerAccountApiOrigin,
} from "./trigger-account-api";

const headers = { "cache-control": "private, no-store" };
export function triggerAccountErrorResponse(error: unknown, request: Request) {
  const known = error instanceof TriggerAccountApiError;
  const status = known ? error.status : 503;
  if (status >= 500)
    logError(
      "public.account.identity-api",
      new Error(known ? error.code : "Account API unavailable"),
      { request, status },
    );
  return Response.json(
    { error: known ? error.code : "TRIGGER_ACCOUNT_API_UNAVAILABLE" },
    { status, headers },
  );
}
export async function handleAccountSessions(request: Request, id?: string) {
  const user = getCustomerContext()?.user;
  if (!user || !/^trigger:[A-Za-z0-9._:-]{1,180}$/.test(user.accountUserId))
    return Response.json({ error: "SIGN_IN_REQUIRED" }, { status: 401, headers });
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  if (!(await accountScopeMatches(request, user.accountUserId)))
    return Response.json({ error: "ACCOUNT_CHANGED" }, { status: 409, headers });
  if (request.method === "DELETE" && !/^[A-Za-z0-9_-]{1,64}$/.test(id ?? ""))
    return Response.json({ error: "TRIGGER_SESSION_NOT_FOUND" }, { status: 404, headers });
  try {
    const settings = env as TriggerWebEnvironment;
    triggerAccountApiOrigin(settings);
    const bearer = await triggerAccountAccessToken(request, settings, user.accountUserId);
    const sessions = verifiedTriggerSessions(
      await requestTriggerAccountApi(settings, bearer, "list-sessions"),
    );
    if (request.method === "GET")
      return Response.json(
        { scope: await accountRequestScope(user.accountUserId), sessions },
        { headers },
      );
    const target = sessions.find((session) => session.id === id);
    if (!target)
      return Response.json({ error: "TRIGGER_SESSION_NOT_FOUND" }, { status: 404, headers });
    const result = verifiedTriggerRevocation(
      await requestTriggerAccountApi(settings, bearer, "revoke-session", id),
      id!,
    );
    const outHeaders = new Headers(headers);
    if (target.current) {
      await forgetTriggerWebSession(request, settings);
      clearTriggerCookies(outHeaders);
    }
    return Response.json({ ...result, current: target.current }, { headers: outHeaders });
  } catch (error) {
    return triggerAccountErrorResponse(error, request);
  }
}
