import { getCustomerContext } from "../../../../../../lib/server/customer-context";
import { readBillingInput } from "../../../../../../lib/server/billing-input";
import { requireSameOrigin } from "../../../../../../lib/server/request";
import {
  membershipAccount,
  requestMembershipRenewal,
} from "../../../../../../lib/server/membership-account";
import { CommerceError } from "../../../../../../lib/domain/commerce-policy";
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export async function GET() {
  const user = getCustomerContext()?.user;
  if (!user) return reply({ code: "ACCOUNT_REQUIRED" }, 401);
  try {
    return reply(await membershipAccount(user.accountUserId));
  } catch {
    return reply({ code: "MEMBERSHIP_UNAVAILABLE" }, 503);
  }
}
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return reply({ code: "ACCOUNT_REQUIRED" }, 401);
  try {
    const input = await readBillingInput(request);
    if (Object.keys(input).sort().join(" ") !== "action version")
      throw new CommerceError("INVALID_INPUT");
    await requestMembershipRenewal(user.accountUserId, input.action, input.version);
    return reply({ pending: true }, 202);
  } catch (error) {
    return error instanceof CommerceError
      ? reply({ code: error.code }, error.status)
      : reply({ code: "MEMBERSHIP_UNAVAILABLE" }, 503);
  }
}
