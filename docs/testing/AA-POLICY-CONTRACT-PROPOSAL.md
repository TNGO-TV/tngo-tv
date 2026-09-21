# Exact-version account policy receipt — proposal for Central review

21 September 2026. Review owner: Central task `01a0c3c3-57b3-7850-9d24-7d94507f105b`. Status: **proposed, not approved or deployed**. Account flow may be prepared independently; no shared schema/migration/Worker or production gate is implemented by this checkpoint. Central/Studios must agree the common receipt envelope before persistence work.

Baseline v86 `85d7525`; candidate `2d1ed1a` inspected read-only. That candidate has document key/title/Markdown/SHA-256 but no structured version, publication state or immutable revision-serving contract. Its old proposed effective date will change; never promote its current hashes into live acceptance requirements. Central must finalize effective date and regenerate the published manifest first.

## Authority and separation

- Derive actor solely from verified server customer context (`getCustomerContext().user.accountUserId`, currently Clerk namespaced ID). Session must be active and email verified through existing authentication. Do not accept actor, email, timestamp, provider mode or receipt ID from POST; no legacy header/email-only fallback for assent. Invalid/unverified/expired session =>401, no writes. A roles/assent receipt never grants a role or entitlement.
- Exact document identity is `(documentKey, version, sha256)` from an immutable server release registry; hash the exact UTF-8 document bytes, not rendered DOM. Version is an opaque nonempty identifier, not a sortable number. Include actual server `recordedAt` in UTC; never client clock/effective date/backfilled creation date.
- `action: assent` records contractual agreement; `action: acknowledge` records receipt of the Privacy notice. Central/Legal chooses which documents/actions are required for accounts. Privacy acknowledgement must not say consent to all processing. Do not infer assent to all five policies from one Terms checkbox.
- Optional tracking preferences remain a **separate** consent flow/store, opt-in by category and revocable. No tracking fields in this request, no consent cookie/localStorage change as a side effect of assent or acknowledgement. Denial leaves optional tracking off; prior settings remain independent.
- No automatic historical receipts from age-entry flags, old workspace terms strings, existing accounts, imported users, page views or continued use. All boxes initially unchecked, no accept-on-navigation, no silent acceptance when a document changes.

## Proposed HTTP contract (not registered by this checkpoint)

`GET /api/account/policy-acceptance`: verified session, `Cache-Control: private, no-store`. Returns a server-issued presentation bound to the current actor, exact active manifest, required actions and a short expiry. Do not put session tokens in it. Server chooses required documents, not the caller.

```json
{
  "presentationId": "opaque-server-id",
  "accountUserId": "clerk:user_example",
  "documents": [
    {"documentKey":"terms","version":"release-version","sha256":"64 lowercase hex","title":"Terms of Use","action":"assent"},
    {"documentKey":"privacy","version":"release-version","sha256":"64 lowercase hex","title":"Privacy & Cookies Policy","action":"acknowledge"}
  ]
}
```

The two documents are an **example**, not a Legal decision to omit Community/Copyright/Creator obligations. Creator/entity requirements belong to Studios; independent asset rights remain separate. Terms, privacy, community and copyright are the account component's supported keys. Legal-approved assent/acknowledgement wording needs a versioned presentation template; retain that template revision alongside receipts.

Links in the prepared UI request `/legal/{documentKey}?version={version}&sha256={sha256}`. **Central must implement exact archived revision resolution**, including mismatch/unknown 404 and no fallback to a newer document, before enabling this flow. Current policy candidate does not enforce these query selectors. Public/Legal must review link/copy accessibility. Do not rely on the current renderer for immutable evidence.

`POST /api/account/policy-acceptance`: same-origin browser request using existing web CSRF/origin controls. JSON:

```json
{
  "presentationId": "opaque-server-id",
  "idempotencyKey": "client-random-uuid",
  "items": [
    {"documentKey":"terms","version":"release-version","sha256":"64 lowercase hex","action":"assent","confirmed":true},
    {"documentKey":"privacy","version":"release-version","sha256":"64 lowercase hex","action":"acknowledge","confirmed":true}
  ]
}
```

Reject missing/extra/duplicate items, unknown fields, false/nonboolean assent, changed version/hash/action, caller actor/time fields and tracking fields. Match the entire canonical item set and presentation to the verified actor and currently active published registry **inside the transaction**. Stale, superseded or expired presentation =>409 `POLICY_PRESENTATION_CHANGED`, no partial writes; client clears all selections and requests a fresh presentation. A failed read never means accepted. Publishing a new manifest concurrently must not admit an obsolete first acceptance.

Idempotency is scoped by actor + key + canonical request hash. Same key/body after a lost response returns the original receipt set/timestamps even if the release later changes; it does **not** make old receipts satisfy new current requirements. Same key/different body=>409 `POLICY_IDEMPOTENCY_CONFLICT`. A separate current-status check gates continuation after such a replay. Validate signature/session on retries as on first writes. Do not trust client success state as access authority.

Successful response, 201 first write / 200 exact replay:

```json
{
  "presentationId": "opaque-server-id",
  "accountUserId": "clerk:user_example",
  "receipts": [
    {"id":"server-receipt-id","documentKey":"terms","version":"release-version","sha256":"64 lowercase hex","action":"assent","recordedAt":"2026-09-21T12:00:00.000Z"},
    {"id":"server-receipt-id-2","documentKey":"privacy","version":"release-version","sha256":"64 lowercase hex","action":"acknowledge","recordedAt":"2026-09-21T12:00:00.000Z"}
  ]
}
```

Other errors: 400 invalid body; 401 session/verification required; 403 origin/authorization denial; 409 presentation or replay conflict; 429 bounded retry; 503 unavailable. All private/no-store, no raw provider/DB details. Network/5xx retains selections and identical retry key, never claims saved. Invalid/mismatched 2xx is an unconfirmed result. Session switch immediately clears UI and keys; late prior-account responses cannot confirm the new account.

## Shared persistence proposal — Central assigns schema/migration

Immutable release registry: document key/version/hash, exact archived bytes or durable immutable reference, real publication timestamp, publication status. Do not overwrite earlier revisions. Separate active-manifest pointer.

Append-only receipt row: server UUID; verified stable actor ID/provider; document key/version/hash FK; action; server UTC timestamp; presentation/template revision; request correlation ID; idempotency record reference. A batch transaction records the full required set plus idempotency request hash/response. Receipt uniqueness and retry indexes are Central's integration responsibility. Keep user-agent/IP collection out unless Legal approves a concrete need/retention rule. No default accepted rows, historical backfill, deletion cascade or invented retention period.

Shared Studios envelope adds separately authorized subject scope `(entityType, entityId)` and capacity/authority assertion for creator assent; the server verifies membership/authority independently. Account assent must not authorize an entity, supply an asset licence, publish media or imply compensation. Studios owns asset-level declarations and their own immutable asset revision/rights evidence.

## Review requested from Central

1. Agree the envelope/idempotency/current-registry rules with Studios and Legal, including required account actions and exact assent wording/template version.
2. Assign shared schema/migration and immutable policy revision delivery; publish no hashes/date until finalized.
3. Select account integration/gating point and server enforcement. Proposed entry is authenticated account review, followed by revalidated safe return destination; never gate sign-out, support, policy access or privacy rights behind assent.

This session has read/wait task tools but no send-message tool. Proposal is available in this owner checkout for Central; no claim that a review request was delivered or approved. Independent prepared UI will remain unmounted until these decisions and backend exist.
