import type { CustomerUser } from "../auth/customer";
import { readCommunityVerification } from "./community-verification-state";
import { getCustomerContext } from "./customer-context";
import { getMembership } from "./membership-state";

type Access = { level: "visitor" | "member_unverified" | "member"; user: CustomerUser | null };

export async function getAccess(): Promise<Access> {
  const context = getCustomerContext();
  if (!context?.user) return { level: "visitor", user: null };
  const { user, db } = context;
  if (!db) throw new Error("Account access database unavailable");
  if (!(await getMembership(db, user.accountUserId)).active) return { level: "visitor", user };
  const verification = await readCommunityVerification(db, user.accountUserId);
  return { level: verification.verified ? "member" : "member_unverified", user };
}
