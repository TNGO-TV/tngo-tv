# Explicit completed-refund observation UI — 8 October 2026

Completed refunds now offer **Check current provider outcome**. It submits the existing refund advance action with the current saved refund application ID/version. Command's completed-refund backend performs provider GETs plus journal observation only, with no native/provider mutation. The client permits this explicit observation even when the saved response is pending or the workspace is held. Active request protection remains synchronous.

A successful validated completed-refund response grants the next explicit observation at that exact version. Starting any request revokes the grant synchronously; failure, timeout, malformed response, or owner loss leaves it revoked. Another observation requires a successful saved-refund GET first. A credit GET cannot restore this grant. A successful completed-refund observation returns a new saved response/version and may grant another explicit check; no automatic request, retry, polling or advance occurs. Target/session remount clears all state.

The completed credit summary labels order status, order version and refunded total as values **at verification**. Current provider outcome/hold remain separately labelled. Header grammar is simplified. No server fields or shared runtime files were changed. No tests, lint, type checking, browser or build was executed while the slot is reserved; validation remains pending.

## Proposed minimal expired-lease recovery UI (not implemented)

Use a server-authoritative boolean `retryAvailable` in the saved response for the exact operation/version. Do not infer expiry from the browser clock or treat `pending` alone as permission. An explicit saved-status GET may enable one separate **Recover interrupted step** button only when `retryAvailable === true`. Explain that this resumes the saved step and may contact the provider; keep ordinary next-step actions disabled while pending.

The UI must map the current saved phase to the existing server-supported recovery action and send the same application operation ID/current version. Never create a new begin request or silently approve a draft/allocation. If recovery requires a reviewed snapshot, retain the exact review boundary rather than guessing. A missing/false flag or unsupported phase leaves only saved-status GET available. The server remains authoritative if eligibility changes between GET and click.

Consume recovery eligibility synchronously on click, block concurrent requests, and require a new successful saved-status GET after every failed/uncertain attempt before another recovery action. A successful response only renders its saved phase; it never auto-submits the next step. Render the button in the operation that granted the flag so a credit read cannot unlock refund recovery or vice versa. The accounting-held flag alone must never grant recovery.

Command should define the flag's exact lease/phase semantics and whether it applies to refund advance, credit advance and/or finalize. No server projection is invented here. Completed-refund provider observation is the separately authorized read-only exception implemented above, not a generic mutation retry override.
