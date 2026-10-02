import { getD1 } from "../../db";
import { CommunityVerificationError, validateCommunityVerificationReview, type CommunityVerification } from "../domain/community-verification";

type VerificationRow = { status: "pending" | "approved" | "rejected" | "revoked"; version: number; requestedAt: string; reviewedAt: string | null; expiresAt: string | null; method: "assisted_identity_review" | null };
const projection = `status, version, method, requested_at AS requestedAt, reviewed_at AS reviewedAt, expires_at AS expiresAt`;
function memberView(row: VerificationRow | null): CommunityVerification {
  if (!row) return { status: "not_requested", version: 0, requestedAt: null, reviewedAt: null, expiresAt: null, method: null, verified: false };
  const verified = row.status === "approved" && !!row.expiresAt && Date.parse(row.expiresAt) > Date.now();
  return { status: row.status === "approved" && !verified ? "expired" : row.status, version: row.version, requestedAt: row.requestedAt, reviewedAt: row.reviewedAt, expiresAt: row.expiresAt, method: row.method, verified };
}
export async function getCommunityVerification(accountUserId: string): Promise<CommunityVerification> {
  return memberView(await getD1().prepare(`SELECT ${projection} FROM community_verifications WHERE account_user_id=?`).bind(accountUserId).first<VerificationRow>());
}
export async function requestCommunityVerification(accountUserId: string, input: unknown): Promise<CommunityVerification> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new CommunityVerificationError("VERIFICATION_INVALID", "Reload your verification status before requesting a check.");
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => key !== "version") || !Number.isSafeInteger(data.version) || (data.version as number) < 0) throw new CommunityVerificationError("VERIFICATION_INVALID", "Reload your verification status before requesting a check.");
  const version = data.version as number;
  const db = getD1();
  if (!(await db.prepare(`SELECT 1 FROM community_member_profiles WHERE account_user_id=?`).bind(accountUserId).first())) throw new CommunityVerificationError("VERIFICATION_PROFILE_REQUIRED", "Save your community profile before requesting verification.", 409);
  const now = new Date().toISOString();
  const result = version === 0
    ? await db.prepare(`INSERT INTO community_verifications(account_user_id,status,version,requested_at)
      VALUES (?,'pending',1,?) ON CONFLICT(account_user_id) DO NOTHING`).bind(accountUserId,now).run()
    : await db.prepare(`UPDATE community_verifications SET status='pending',version=version+1,requested_at=?,
      reviewed_at=NULL,reviewer_account_id=NULL,method=NULL,evidence_reference=NULL,expires_at=NULL
      WHERE account_user_id=? AND version=? AND (status IN ('rejected','revoked') OR (status='approved' AND expires_at<=?))`)
      .bind(now,accountUserId,version,now).run();
  if (result.meta.changes !== 1) throw new CommunityVerificationError("VERIFICATION_CONFLICT", "This verification request changed. Reload its status before requesting again.", 409);
  return getCommunityVerification(accountUserId);
}
// Owner-only route authorization is mandatory before calling either review service.
export async function listCommunityVerificationRequests(offset = 0) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new CommunityVerificationError("VERIFICATION_INVALID", "Choose a valid review page.");
  const rows = (await getD1().prepare(`SELECT v.account_user_id AS accountUserId,p.display_name AS displayName,
    v.status,v.version,v.method,v.requested_at AS requestedAt,v.reviewed_at AS reviewedAt,v.expires_at AS expiresAt
    FROM community_verifications v JOIN community_member_profiles p ON p.account_user_id=v.account_user_id
    ORDER BY CASE WHEN v.status='pending' THEN 0 ELSE 1 END,v.requested_at,v.account_user_id LIMIT 100 OFFSET ?`).bind(offset).all<VerificationRow & { accountUserId: string; displayName: string }>()).results;
  return rows.map(row => ({ accountUserId: row.accountUserId, displayName: row.displayName, ...memberView(row) }));
}
export async function reviewCommunityVerification(accountUserId: string, reviewerAccountId: string, input: unknown): Promise<CommunityVerification> {
  if (!reviewerAccountId || accountUserId === reviewerAccountId) throw new CommunityVerificationError("VERIFICATION_SELF_REVIEW", "Another TNGO reviewer must perform this check.", 403);
  const review = validateCommunityVerificationReview(input);
  const now = new Date().toISOString();
  const result = await getD1().prepare(`UPDATE community_verifications SET status=?,version=version+1,
    reviewed_at=?,reviewer_account_id=?,method=CASE WHEN ?='approved' THEN ? ELSE method END,
    evidence_reference=CASE WHEN ?='approved' THEN ? ELSE evidence_reference END,
    expires_at=CASE WHEN ?='approved' THEN ? ELSE expires_at END
    WHERE account_user_id=? AND version=? AND status=?`)
    .bind(review.decision, now, reviewerAccountId, review.decision, review.method ?? null,
      review.decision, review.evidenceReference ?? null, review.decision, review.expiresAt ?? null,
      accountUserId, review.version, review.decision === "revoked" ? "approved" : "pending").run();
  if (result.meta.changes !== 1) throw new CommunityVerificationError("VERIFICATION_CONFLICT", "This verification request changed. Reload it before reviewing.", 409);
  return getCommunityVerification(accountUserId);
}
