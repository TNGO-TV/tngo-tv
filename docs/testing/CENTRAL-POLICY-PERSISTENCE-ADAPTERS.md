# Shared receipt service — adapter handoff, 21 September 2026

Central implements `lib/server/policy-acceptance.ts` and migration `0035_policy_receipt_persistence.sql`. Import the service from the integrated Central commit. Do not create another schema or copy the older prepared forms over Central changes. This service is unmounted; no requirement/release/template rows are seeded. It does not publish policies, activate review hashes, backfill assent or grant account/channel/media privileges.

## Adapter interface

```ts
import {
  presentPolicyAcceptance, submitPolicyAcceptance, policyAcceptanceStatus,
  type PolicyTarget,
} from "../../lib/server/policy-acceptance"; // adjust relative import

const account: PolicyTarget = { purpose: "account" };
// Service resolves stable channel and owning organization itself.
const creator: PolicyTarget = {
  purpose: "creator", channelSlug: slug,
  representedParty: { kind: "organization", legalName: "Exact displayed name" },
};
```

- `presentPolicyAcceptance(request, target): Promise<Response>` returns `{required:false,presentation:null}` while inactive, or `{required:true,presentation:{presentationId,accountUserId,templateVersion,published:true,expiresAt,documents,wording,...creatorScope}}`. Unwrap `presentation` for the component. Presentations last 15 minutes; at most 30 unexpired presentations per actor. Persisted documents are exact tuples/title/action; the immutable template provides the wording. Render the supplied wording rather than silently substituting old hardcoded wording. Account required set remains Legal's decision. Creator set is creators/terms/community, all assent.
- `submitPolicyAcceptance(request, target): Promise<Response>` reads and strictly validates the original request JSON; pass the original Request, not a consumed body. Account body remains `{presentationId,idempotencyKey,items}`. Creator body also requires `templateVersion,entityType,entityId,representedParty,capacityConfirmed:true,authorityConfirmed:true`. Items contain only `documentKey,version,sha256,action,confirmed:true`. Generate a random key of 16–100 ASCII letters/digits/underscore/hyphen (UUID works). The complete immutable receipt response has the existing account/creator envelope and `receipts`; creator confirmations and party are retained too.
- `policyAcceptanceStatus(target): Promise<Response>` returns `{required,current,generation}`. Call separately before safe continuation. A successful old replay is not evidence of current acceptance. No requirement means `required:false,current:true`; this conveys no additional role/entitlement.

All functions require the existing verified active-email Clerk customer context. Headers cannot supply a fallback principal. The service re-resolves channel membership itself: active scoped brand_admin or a Clerk-bound platform owner with active organization membership and channel workspace. Ordinary members/viewers cannot submit. The final insert repeats current channel authority inside SQL; retries authenticate and authorize again.

Keep the existing Clerk middleware around the assigned account and brand-studio paths. Never construct a synthetic customer context in production adapters. Preserve service HTTP statuses, JSON errors and `Cache-Control: private, no-store`. POST checks the existing same-origin rule. If an adapter uses a POST operation to obtain a creator presentation, it must also enforce same-origin before issuing that presentation. Do not turn receipt errors into success or enable continuation from client state alone.

First write is 201; exact replay is 200 with original IDs/timestamps. A different canonical request on the same actor/key gives 409 `POLICY_IDEMPOTENCY_CONFLICT`. Stale/expired presentation or template/documents gives 409 `POLICY_PRESENTATION_CHANGED`; actor/scope/confirmation denial gives 403; invalid session 401; malformed/extra fields 400; presentation issuance limit 429; storage failure 503. On unconfirmed/network/503 responses preserve the original key and body. On 409 reload/review; never silently resubmit new documents.

## Required Studio form change

Collect and normalize the represented party **before** issuing a creator presentation. The service includes that exact party snapshot with the review; changing kind/name requires a new presentation and clearing all confirmations. The existing prepared form currently collects party after presentation and therefore needs this small workflow change before mounting. Capacity and authority remain separate affirmative confirmations on submission. The adapter can inspect `request.clone()` if needed to resolve the target party without consuming the original POST body; the service still checks it against the persisted presentation. Do not infer a legal organization identity from a channel label.

## Persistence and future activation

Releases store immutable arrays of `{documentKey,version,sha256,title,markdown}` with exact UTF-8 bytes and nullable `published_at`. Templates store immutable `{wording,items:[{documentKey,action}]}` with independent version and purpose. Issuance verifies required hashes and action semantics. Published records must be inserted under new IDs; neither candidates nor templates are edited in place. A null publication date cannot be activated. No registration/publication HTTP endpoint is added here.

Requirement rows have `purpose`, monotonic `generation`, nullable `release_id`/`template_version`. Create once at generation 1; thereafter use an explicit UPDATE with expected generation and increment by one. Do not use REPLACE/UPSERT. Disable by setting both references NULL in a new generation; deletion/reuse is forbidden. New templates, releases or reactivation require a new generation even for identical tuples. Central's later authorized release must register final Legal-approved bytes/templates and synchronize the public immutable archive and published pointer in one validated release process. The September14 review remains inactive.

One conditional INSERT creates the receipt batch with canonical request digest and exact saved response. A SQLite AFTER INSERT trigger derives all document receipt rows; any failure rolls back the whole statement. BEFORE guards validate the complete current presentation; uniqueness and insert guards prevent competing requests, updates, deletes or REPLACE from modifying history. There are no dependent post-commit writes and no deletion cascades. This also avoids relying on D1 reads outside a transaction for the current-manifest guard. D1 prepared statements and transaction behavior reference: https://developers.cloudflare.com/d1/worker-api/d1-database/ .

Append-only is an application integrity rule, not a permanent-retention policy. Retention/deletion/legal hold and backups still require Legal/operator disposition before activation. No email/IP/user-agent receipt snapshot is added. No tracking consent, asset licence, editorial publication or existing-media rights are inferred.
