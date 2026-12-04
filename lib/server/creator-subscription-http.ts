import { logError } from "./log";
import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { CommerceError } from "../domain/commerce-policy";
import { readJsonBody, JsonBodyError } from "./json-body";
import {
  getCreatorSubscriptionBilling,
  startCreatorSubscription,
  refreshCreatorSubscription,
  cancelCreatorSubscription,
} from "./creator-subscriptions";
type Options = { getDatabase?: () => D1DatabaseSession };
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
function failure(error: unknown, request: Request) {
  const code =
    error instanceof CommerceError || error instanceof JsonBodyError
      ? error.code
      : "SUBSCRIPTION_UNAVAILABLE";
  const status =
    error instanceof CommerceError
      ? error.status
      : error instanceof JsonBodyError
        ? error.code === "PAYLOAD_TOO_LARGE"
          ? 413
          : 400
        : 503;
  if (
    status >= 500 &&
    !request.signal.aborted &&
    !(error instanceof Error && error.name === "AbortError")
  )
    logError("payments.creator.subscription", error, { request, status });
  return Response.json({ code }, { status, headers });
}
export function createCreatorSubscriptionHttp(options: Options = {}) {
  const database = options.getDatabase ?? (() => getD1().withSession("first-primary"));
  async function GET(request: Request) {
    const user = getCustomerContext()?.user;
    if (!user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
    if (new URL(request.url).search)
      return Response.json({ code: "INVALID_SUBSCRIPTION_QUERY" }, { status: 400, headers });
    try {
      const db = database();
      return Response.json(await getCreatorSubscriptionBilling(db, user), { headers });
    } catch (error) {
      return failure(error, request);
    }
  }
  async function POST(request: Request) {
    const user = getCustomerContext()?.user;
    if (!user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
    const denied = requireSameOrigin(request);
    if (denied) return denied;
    if (new URL(request.url).search)
      return Response.json({ code: "INVALID_SUBSCRIPTION_QUERY" }, { status: 400, headers });
    try {
      const input = await readJsonBody(request, 2048);
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
      const value = input as Record<string, unknown>,
        db = database();
      if (value.action === "start")
        return Response.json(await startCreatorSubscription(db, user, input), { headers });
      if (
        Object.keys(value).sort().join(" ") !== "action subscriptionId" ||
        typeof value.subscriptionId !== "string"
      )
        throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
      if (value.action === "refresh")
        return Response.json(await refreshCreatorSubscription(db, user, value.subscriptionId), {
          headers,
        });
      if (value.action === "cancel")
        return Response.json(await cancelCreatorSubscription(db, user, value.subscriptionId), {
          headers,
        });
      throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
    } catch (error) {
      return failure(error, request);
    }
  }

  return { GET, POST };
}
