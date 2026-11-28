export type CommunityVerificationStatus =
  "not_requested" | "pending" | "approved" | "rejected" | "revoked" | "expired";
export type CommunityVerification = {
  status: CommunityVerificationStatus;
  version: number;
  requestedAt: string | null;
  reviewedAt: string | null;
  expiresAt: string | null;
  verified: boolean;
  method: "assisted_identity_review" | null;
};
export class CommunityVerificationError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export type CommunityVerificationReview = {
  version: number;
  decision: "approved" | "rejected" | "revoked";
  method?: "assisted_identity_review";
  evidenceReference?: string;
  expiresAt?: string;
  confirmedCheck?: true;
};
export function validateCommunityVerificationReview(input: unknown): CommunityVerificationReview {
  const invalid = () =>
    new CommunityVerificationError(
      "VERIFICATION_INVALID",
      "Check the review details and reload the request if necessary.",
    );
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const data = input as Record<string, unknown>;
  if (
    Object.keys(data).some(
      (key) =>
        ![
          "version",
          "decision",
          "method",
          "evidenceReference",
          "expiresAt",
          "confirmedCheck",
        ].includes(key),
    )
  )
    throw invalid();
  if (
    !Number.isSafeInteger(data.version) ||
    (data.version as number) < 1 ||
    !["approved", "rejected", "revoked"].includes(String(data.decision))
  )
    throw invalid();
  if (data.decision === "approved") {
    if (
      data.method !== "assisted_identity_review" ||
      data.confirmedCheck !== true ||
      typeof data.evidenceReference !== "string" ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(data.evidenceReference)
    ) {
      throw new CommunityVerificationError(
        "VERIFICATION_EVIDENCE_REQUIRED",
        "Confirm the identity check and enter its opaque evidence reference. Do not enter identity documents or personal details.",
      );
    }
    const expiry = typeof data.expiresAt === "string" ? Date.parse(data.expiresAt) : NaN;
    const now = Date.now();
    if (!Number.isFinite(expiry) || expiry <= now || expiry > now + 366 * 86400000)
      throw new CommunityVerificationError(
        "VERIFICATION_EXPIRY_INVALID",
        "Choose an expiry within the next 366 days.",
      );
    return {
      version: data.version as number,
      decision: "approved",
      method: "assisted_identity_review",
      evidenceReference: data.evidenceReference,
      expiresAt: new Date(expiry).toISOString(),
      confirmedCheck: true,
    };
  }
  if (
    ["method", "evidenceReference", "expiresAt", "confirmedCheck"].some(
      (key) => data[key] !== undefined,
    )
  )
    throw invalid();
  return { version: data.version as number, decision: data.decision as "rejected" | "revoked" };
}
