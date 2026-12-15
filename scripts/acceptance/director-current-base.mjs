/** Verify the reconciled candidate without overwriting earlier milestone receipts. */
import { runDirectorReview } from "./director-opli-review.mjs";
await runDirectorReview({
  artifactDecisions: true,
  outputDirectory: "docs/evidence/director-current-base/joined",
});
