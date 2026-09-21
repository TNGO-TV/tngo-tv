# Central policy acceptance contract v1

21 September 2026. Central engineering decision for the next implementation run. Supersedes conflicting terminology in AA-POLICY-CONTRACT-PROPOSAL.md and STUDIO-ASSENT-CONTRACT-PROPOSAL-20260921.md; retain both proposals as provenance. This is **engineering contract approval**, not policy publication, Legal approval of final assent wording, a database migration or a recorded acceptance.

## Canonical contract

Shared types: `lib/domain/policy-acceptance.ts`. Presentations carry `presentationId`, verified `accountUserId`, `templateVersion`, `published` and exact documents (`documentKey`, opaque `version`, lowercase SHA-256 of UTF-8 Markdown, `action`, display `title`). Receipt responses repeat the actor, presentation and template version and return one receipt per required document: server ID, exact tuple/action and server UTC `recordedAt`. Use millisecond ISO UTC output. Account form now checks the template and published state as Studio already does. Browser checks are defense in depth; the server is authoritative.

Both flows use `presentationId`, a client random `idempotencyKey` and exact confirmed `items`. Account POST need not repeat the template: the server resolves it from the presentation. Studio repeats `templateVersion` and entity information; match those to the server-issued presentation, not merely the request itself. Server chooses required documents/actions and rejects extra/duplicate/missing items and untrusted actor/time/receipt fields.

Contractual assent and Privacy notice acknowledgement remain distinct. Optional tracking consent is a separate, revocable preference and cannot be set by either endpoint. No old age flag, workspace tag, page view or account history becomes an acceptance receipt.

## Identity, channel authority and represented party

Resolve a live verified identity through the existing customer context, requiring an active, verified-email Clerk account. Resolve all channel permissions server-side. No email-only/legacy-header principal may write a new-policy receipt. A platform owner or a scoped `brand_admin` may submit a creator presentation only after channel membership/authority checks. Ordinary members/viewers cannot bind an entity. The person separately affirms capacity and authority; a role or typed business name does not establish a company's identity or registration.

Studio scope is `entityType: channel`, stable server-resolved `entityId`, and represented party `{kind: individual|organization, legalName}`. Preserve the exact normalized displayed party snapshot and capacity/authority confirmations with the presentation and receipt batch; changes require fresh review. Do not infer a separate organization ID from a channel label. Resolve the owning organization from the channel server-side. Stable actor ID is sufficient for the common receipt; do not add the preliminary Studio proposal's actor email/IP/user-agent snapshot without a concrete retained-data requirement.

Creator required documents are creators plus incorporated terms and community, with explicit assent. Account infrastructure supports terms/community/copyright assent and privacy acknowledgement. Final required account set and template wording must be checked against Legal's release before activation; the two-document AA fixture is not that decision. Keep template content immutable and independently versioned. Do not overwrite a template under an existing version.

## Persistence ownership and atomic behavior

Central alone authors the next shared migration; inspect the current migration journal at implementation time, rather than allowing owner branches to reserve competing numbers. Proposed shared module: `lib/server/policy-acceptance.ts`. Account endpoints: `/api/account/policy-acceptance`. Scoped Studio endpoints: `/api/brand-studio/channels/[slug]/policy-acceptance`. These paths are assigned contracts and **are not registered in this checkpoint**.

Persistence needs immutable document/release/template records, an active requirement pointer by purpose, actor/scope-bound expiring presentations, append-only batch/document receipts, and actor-scoped idempotency request digests with the original response. Preserve historical revisions and receipts. A published policy is immutable; new bytes mean a new revision and hash. Publication status is server-owned, never trusted from a client boolean.

All first-write receipt rows, idempotency response and current-manifest guard must succeed or fail in one transaction. A conditional compare against the current published bundle must guard every dependent statement so losing/stale writers cannot alter a winner's result—the same class of defect fixed in the Studio rights transaction. Changed/expired presentation returns 409 POLICY_PRESENTATION_CHANGED with zero partial writes. Validate exact actor, scope, required documents and template inside that atomic operation.

Authenticate and authorize every retry. Actor + idempotency key + canonical request digest identifies a replay. Same key/body returns the original receipt IDs/timestamps (200), including after a release changes; different body conflicts (409 POLICY_IDEMPOTENCY_CONFLICT). A replay never satisfies new requirements automatically: perform a separate current-status check before continuation. First write is 201. Use 400 invalid input, 401 invalid session, 403 origin/scope denial, 429 bounded retry and 503 unavailable; private/no-store throughout. Preserve existing same-origin/CSRF protections. Network/unconfirmed responses preserve the identical retry identity.

Avoid deletion cascades/default accepted rows and historical backfill. Retention/deletion/legal hold handling must be explicitly reconciled with actual operations; do not invent permanent retention or erase verified backups.

## Immutable policy delivery implemented in this checkpoint

`app/legal/revisions/review-20260914-v1.json` preserves the original Legal bytes; `release-manifest.json` records their exact declared hashes, candidate state and null publication date. `/legal/[policy]?version=...&sha256=...` serves only an exact archived tuple. Partial, repeated, unknown and mismatched selectors return 404. Unqualified URLs currently show the preserved review copy and explicitly state it is not effective. Exact review retrieval is not a published acceptance bundle. `currentPublishedPolicyRelease()` currently returns null.

Before release, create a **new** immutable revision with the actual effective date and regenerated hashes; retain the September 14 review archive and source package. Extend the archive registry and choose the actual active published revision only through the validated release process. Update the unqualified display pointer consistently. Do not simply flip the review copy to published or reuse its hashes after changing text. Freeze/verify all manifest/archive hashes in the release validation.

## Mounting, access and asset declarations

Keep both prepared forms unmounted until durable endpoints, immutable published documents, required templates and server enforcement exist. Account review may be linked from authenticated account entry and continue to a revalidated safe return destination only after a server current-status check. Policy access, sign-out, support and privacy rights remain reachable without assent. Account acknowledgement alone grants no course, payment, channel or owner privileges.

Creator receipt, per-asset declaration and independent editorial publication remain separate. Studio's integrated fix binds rights revisions to upload/asset/media IDs and prevents losing concurrent writes from modifying the winner's state. It does not supply a new licence schedule for historic media. Future receipt linkage must preserve exact asset revision, granted uses/period/territory/restrictions and separate publication approval. Existing 35 public originals remain the released catalogue; no retrospective acceptance, reimport or duplicate upload.

## Next-run proof

Use migrated local SQL plus actual handlers to prove atomic receipt batches, concurrent manifest changes, lost response/exact replay, conflicting keys, verified-session and cross-account/channel denial. Then run the combined verifier and built account/Studio review flows. Real hosted acceptance still requires real account holders choosing their own boxes and scoped private-media tests. Fixtures cannot close that gate. Physical browser/screen-reader/zoom and operational Legal conditions stay separately tracked.
