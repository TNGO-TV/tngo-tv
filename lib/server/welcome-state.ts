import { readCommunityVerification } from "./community-verification-state";
import { getMembership } from "./membership-state";
import { logError } from "./log";

export type WelcomeState = {
  membership: "active" | "none";
  verification: "verified" | "pending" | "not_requested" | "rejected";
  social: "ready" | "not_started";
};

/** Where a new member stands on the three things that make them a full TNGO member. Each part
 * degrades to its starting state on its own if it cannot be read. */
export async function welcomeState(db: D1Database, accountUserId: string): Promise<WelcomeState> {
  const [membership, verification, social] = await Promise.all([
    getMembership(db, accountUserId)
      .then((value) => (value.active ? ("active" as const) : ("none" as const)))
      .catch((error) => {
        logError("welcome.membership", error);
        return "none" as const;
      }),
    readCommunityVerification(db, accountUserId)
      .then((value) =>
        value.verified
          ? ("verified" as const)
          : value.status === "pending"
            ? ("pending" as const)
            : value.status === "rejected"
              ? ("rejected" as const)
              : ("not_requested" as const),
      )
      .catch((error) => {
        logError("welcome.verification", error);
        return "not_requested" as const;
      }),
    db
      .prepare("SELECT onboarded FROM social_profiles WHERE account_user_id=? AND status='active'")
      .bind(accountUserId)
      .first<{ onboarded: number }>()
      .then((row) => (row?.onboarded ? ("ready" as const) : ("not_started" as const)))
      .catch((error) => {
        logError("welcome.social", error);
        return "not_started" as const;
      }),
  ]);
  return { membership, verification, social };
}
