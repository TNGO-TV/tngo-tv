/**
 * TNGO's check on what brands, creators and teachers upload (owner rule, 30 Nov 2026): an
 * illegal-content check only, with two outcomes. TNGO does not approve or send back content for
 * taste, quality or opinion. Until the owner says otherwise an upload still passes the check
 * before it is public.
 *
 * The review tables (studio_media_reviews, studio_flare_reviews, creator_submissions,
 * creator_submission_events, studio_media_mail) were created with CHECK constraints that name
 * the old outcomes; migrations are additive, so they keep storing 'approved' for cleared and
 * 'changes_requested' / 'needs_changes' for removed. This module is the only place that maps
 * between the two vocabularies.
 */
export type ContentCheckOutcome = "cleared" | "removed";

export const CONTENT_CHECK_OUTCOMES: readonly ContentCheckOutcome[] = ["cleared", "removed"];

export const isContentCheckOutcome = (value: unknown): value is ContentCheckOutcome =>
  value === "cleared" || value === "removed";

/** The stored review status for an outcome. */
export const storedReviewStatus = (outcome: ContentCheckOutcome) =>
  outcome === "cleared" ? "approved" : "changes_requested";

/** The outcome a stored review status records; anything else is still waiting for the check. */
export function contentCheckState(stored: string | null | undefined) {
  if (stored === "approved") return "cleared" as const;
  if (stored === "changes_requested" || stored === "removed") return "removed" as const;
  return "pending" as const;
}

export const CONTENT_CHECK_LABELS = {
  pending: "Awaiting check",
  cleared: "Cleared",
  removed: "Removed as illegal",
} as const;

export const contentCheckLabel = (stored: string | null | undefined) =>
  CONTENT_CHECK_LABELS[contentCheckState(stored)];

/** The removal reason is required: it is the record of why content was removed. */
export const REMOVAL_REASON_REQUIRED = "Give the legal reason for the removal.";
