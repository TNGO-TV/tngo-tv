import type { CustomerUser } from "../auth/customer";
import { getCommunityVerification } from "./community-verification";
import { getCustomerContext } from "./customer-context";
import { getMembership } from "./membership";

type Access = { level: "visitor" | "member_unverified" | "member"; user: CustomerUser | null };

export async function getAccess(): Promise<Access> {
  const user = getCustomerContext()?.user ?? null;
  if (!user || !(await getMembership(user.accountUserId)).active) return { level: "visitor", user };
  const verification = await getCommunityVerification(user.accountUserId);
  return { level: verification.verified ? "member" : "member_unverified", user };
}
