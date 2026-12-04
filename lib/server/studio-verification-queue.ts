import { getD1 } from "../../db";
import { CommunityVerificationError } from "../domain/community-verification";

const statuses = ["pending", "approved", "expired", "rejected", "revoked"] as const;
type Status = (typeof statuses)[number];
type QueueItem = {
  accountUserId: string;
  displayName: string;
  status: Status;
  version: number;
  requestedAt: string;
  expiresAt: string | null;
};

export async function verificationQueue(status: string, offset: number) {
  if (
    (status !== "all" && !statuses.some((value) => value === status)) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    offset % 25 !== 0
  ) {
    throw new CommunityVerificationError("VERIFICATION_INVALID", "Choose a valid review page.");
  }
  const pageSize = 25;
  const db = getD1();
  const now = new Date().toISOString();
  const queue = `WITH queue AS (
    SELECT v.account_user_id AS accountUserId, p.display_name AS displayName,
      CASE WHEN v.status='approved' AND (v.expires_at IS NULL OR v.expires_at<=?) THEN 'expired' ELSE v.status END AS status,
      v.version, v.requested_at AS requestedAt, v.expires_at AS expiresAt
    FROM community_verifications v JOIN community_member_profiles p ON p.account_user_id=v.account_user_id
  )`;
  const [totals, page] = await db.batch([
    db.prepare(queue + " SELECT status, COUNT(*) AS count FROM queue GROUP BY status").bind(now),
    db
      .prepare(
        queue +
          " SELECT * FROM queue WHERE (?='all' OR status=?) ORDER BY requestedAt, accountUserId LIMIT ? OFFSET ?",
      )
      .bind(now, status, status, pageSize, offset),
  ]);
  const counts: Record<Status | "all", number> = {
    all: 0,
    pending: 0,
    approved: 0,
    expired: 0,
    rejected: 0,
    revoked: 0,
  };
  for (const row of totals.results as { status: Status; count: number }[]) {
    counts[row.status] = row.count;
    counts.all += row.count;
  }
  return {
    requests: page.results as QueueItem[],
    counts,
    pageSize,
    total: counts[status as keyof typeof counts],
    offset,
  };
}
