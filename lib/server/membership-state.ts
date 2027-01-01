export const MEMBERSHIP_PAST_DUE_GRACE_MS = 0;
export const MEMBERSHIP_RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;

export type MembershipStateRow = {
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: number;
};

export async function getMembership(
  db: D1Database,
  accountUserId: string,
): Promise<{ active: boolean; periodEnd: string | null; cancelAtPeriodEnd: boolean }> {
  const row = await db
    .withSession("first-primary")
    .prepare(
      `
    SELECT status, current_period_end AS periodEnd, cancel_at_period_end AS cancelAtPeriodEnd
    FROM memberships WHERE account_user_id=?`,
    )
    .bind(accountUserId)
    .first<MembershipStateRow>();
  const paid = membershipState(row);
  if (paid.active) return paid;
  return (await complimentaryMembership(db.withSession("first-primary"), accountUserId)) ?? paid;
}

export async function complimentaryMembership(db: Pick<D1Database, "prepare">, account: string) {
  let latest;
  try {
    latest = await db
      .prepare(
        `
    SELECT d.decision,d.expires_at AS ends
    FROM invitations i JOIN invitation_membership_decisions d ON d.invitation_id=i.id
    WHERE i.accepted_user_id=? AND i.status='accepted'
    ORDER BY d.revision DESC LIMIT 1`,
      )
      .bind(account)
      .first<{ decision: string; ends: number | null }>();
  } catch (error) {
    // Older deployments have paid memberships only. Never infer a grant from a missing table.
    if (
      error instanceof Error &&
      /no such table: (?:main\.)?invitation_membership_decisions\b/i.test(error.message)
    )
      return null;
    throw error;
  }
  if (latest?.decision !== "grant" || (latest.ends !== null && latest.ends <= Date.now()))
    return null;
  return {
    active: true,
    periodEnd: latest.ends === null ? null : new Date(latest.ends).toISOString(),
    cancelAtPeriodEnd: false,
  };
}

export function membershipState(row: MembershipStateRow | null) {
  return {
    active: Boolean(
      row &&
      ((row.status === "active" &&
        Date.now() <
          Date.parse(row.periodEnd ?? "") +
            (row.cancelAtPeriodEnd ? 0 : MEMBERSHIP_RENEWAL_GRACE_MS)) ||
        (row.status === "past_due" &&
          MEMBERSHIP_PAST_DUE_GRACE_MS > 0 &&
          Date.now() <
            Date.parse(row.periodEnd ?? "") +
              (row.cancelAtPeriodEnd ? 0 : MEMBERSHIP_PAST_DUE_GRACE_MS))),
    ),
    periodEnd: row?.periodEnd ?? null,
    cancelAtPeriodEnd: Boolean(row?.cancelAtPeriodEnd),
  };
}
