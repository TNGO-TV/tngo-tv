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
  return membershipState(row);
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
