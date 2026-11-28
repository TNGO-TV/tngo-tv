import type { CustomerUser } from "../auth/customer";
import { getCommunityVerification } from "./community-verification";
import { getCustomerContext } from "./customer-context";

type Access = { level: "visitor" | "member_unverified" | "member"; user: CustomerUser | null };

// B4 supplies the paid membership lookup. Until it lands, no account has a paid entitlement.
const hasPaidMembership = async (_accountUserId: string): Promise<boolean> => false;

export async function getAccess(
  _request: Request,
  membership = hasPaidMembership,
): Promise<Access> {
  const user = getCustomerContext()?.user ?? null;
  if (!user || !(await membership(user.accountUserId))) return { level: "visitor", user };
  const verification = await getCommunityVerification(user.accountUserId);
  return { level: verification.verified ? "member" : "member_unverified", user };
}
