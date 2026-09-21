# Studio assent contract proposal — review required

For Central task01a0c3c3-57b3-7850-9d24-7d94507f105b and AA Three. Production v86/85d7525; policy candidate2d1ed1a is unpublished. No shared migration/schema or durable acceptance endpoint is created by this proposal. Existing workspace terms strings and historic rights flags are not new-policy assent.

## Shared receipt envelope requested from Academy/Central

Use one server-authoritative immutable receipt primitive: receipt ID, purpose, verified accountUserId, actor email snapshot, organization ID and optional channel/entity scope, document list {key,version,sha256}, server acceptedAt, explicit affirmative action, request/idempotency identifier and payload digest. Require same-origin/CSRF and verified server identity. Never accept actor or acceptedAt supplied by the client. Store append-only; same request ID with different payload conflicts. Exact replay returns the original receipt/time. Never backfill old access, age storage or old workspace terms.

A server-owned published bundle is mandatory. Re-resolve it atomically with receipt persistence: changed hash/version (even unchanged display version) returns409 without a receipt. Unpublished/retired bundle returns unavailable. Central supplies actual effective date and final hashes. Candidate14September hashes are review evidence only, never an active release configuration.

## Studios extension

Purpose creator_entity_agreement; bind channel ID and represented party {kind:individual|organization,legalName}, plus explicit age/capacity and authority-to-bind confirmations. Account-policy assent and channel access are not authority to bind another entity. Require existing scoped administration (brand_admin or owner) plus affirmative authority; do not broaden memberships. Confirm minimum accepting role with Central/Academy before activation.

Bundle includes creators plus incorporated terms and community documents. Show all exact versions and hashes with document links; explicit unchecked assent and separate authority confirmation. Privacy acknowledgement is not optional tracking consent; neither is implied by this creator receipt. No fee, commission, worldwide/perpetual rights or public licence follows from acceptance.

## Separate per-asset declaration

Retain the existing immutable media_rights_declarations sequence, scoped guard and optimistic concurrency. Future enhanced declaration must bind receipt ID, organization/channel, canonical media ID, immutable asset ID, upload ID and declaration version; verify linkage server-side inside the transaction. Identify rights owner and exact permitted uses, territory/period/restrictions and necessary music/third-party permissions. Replacement media requires its own declaration. Receipt acceptance alone must never fill these fields.

Existing per-upload technical permission flags remain legacy declarations, not proof of the new agreement or a completed public licence schedule. Publication requires a separately reviewed exact-version record and independent release decision. Unspecified public uses remain ungranted. Do not invent perpetual/worldwide scope or mutate old declarations. A future publication record needs the Legal-required audience, territory, period, uses, credits, restrictions, paid-access and expiry-treatment fields.

## Decisions requested before shared writes

1. Academy/Central canonical receipt type/module/API names and idempotency contract.
2. Central-owned migration number/storage, receipt FK and transaction mechanism for current published bundle validation.
3. Minimum accepting role and represented-entity validation/snapshot rules; no implicit authority from a channel label.
4. Final published bundle hashes/date and asset declaration/publication-schedule enforcement rollout for legacy media. Existing public originals must not be retrospectively described as new-policy accepted.

Independent Studios work proceeds: reusable exact-bundle assent form/validation (not mounted or persisted until contract approval), and actual per-asset rights editor/request safeguards. No production mutation, import restart, legal publication or auth-policy change. This document is a review request, not an agreement reached. No task messaging capability is available here; mirrored coordination copy provides the discoverable request.

## Academy alignment observed 21 September

Read AA Three's docs/testing/AA-POLICY-CONTRACT-PROPOSAL.md in its assigned checkout. Adopt its presentationId, documentKey/version/sha256/action, idempotencyKey, verified accountUserId, recordedAt and receipts-array envelope, immutable revision links and exact retry semantics. Studio additions: entityType/channel entityId, representedParty, templateVersion and affirmative capacity/authority. Same-key exact replay returns original receipt even after registry changes, but never satisfies changed current requirements without a new current-status check. This corrects the preliminary envelope terminology above (recordedAt, not acceptedAt). No title is sent as an authoritative item field.

Prepared component remains unmounted like Academy's component. It refuses unpublished/invalid presentations, clears confirmations on actor/channel/document/template changes, preserves exact retry keys on uncertain results, and does not treat malformed success as a receipt. Central must provide immutable document delivery; current legal query parameters alone do not prove archived revision matching. Agreement on these design points is an alignment proposal, not Central approval or durable acceptance.
