import type { CommunityVerification } from "../domain/community-verification";

type VerificationRow = {
  status: "pending" | "approved" | "rejected" | "revoked";
  version: number;
  requestedAt: string;
  reviewedAt: string | null;
  expiresAt: string | null;
  method: "assisted_identity_review" | null;
};
const projection = `status, version, method, requested_at AS requestedAt, reviewed_at AS reviewedAt, expires_at AS expiresAt`;
function memberView(row: VerificationRow | null): CommunityVerification {
  if (!row)
    return {
      status: "not_requested",
      version: 0,
      requestedAt: null,
      reviewedAt: null,
      expiresAt: null,
      method: null,
      verified: false,
    };
  const verified =
    row.status === "approved" && !!row.expiresAt && Date.parse(row.expiresAt) > Date.now();
  return {
    status: row.status === "approved" && !verified ? "expired" : row.status,
    version: row.version,
    requestedAt: row.requestedAt,
    reviewedAt: row.reviewedAt,
    expiresAt: row.expiresAt,
    method: row.method,
    verified,
  };
}
export async function readCommunityVerification(
  db: D1Database,
  accountUserId: string,
): Promise<CommunityVerification> {
  return memberView(
    await db
      .prepare(`SELECT ${projection} FROM community_verifications WHERE account_user_id=?`)
      .bind(accountUserId)
      .first<VerificationRow>(),
  );
}
