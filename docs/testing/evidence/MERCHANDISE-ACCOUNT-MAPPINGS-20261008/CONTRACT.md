# Owner-reviewed merchandise account mapping registry

`createMerchandiseAccountMappings({db})` uses existing audit/outbox tables; no migration, HTTP route or native write is added. Construct it with a raw primary D1 session, not a wrapper whose batches call this registry, to avoid recursive mapping checks.

## Server-only interface

- `provision({accountUserId,expectedRevision,requestId,reason,approvedAccount:{binding,pricelistId}})` requires a current Clerk owner identity, canUseOwnerMembership, and active org_tngo owner/platform_owner membership. `binding` is the exact existing MerchandisePaymentBinding; its account must match, scope is company 1/website 1/test/USD, and binding.revision must equal expectedRevision+1. pricelistId is a positive safe integer. Native/provider IDs are owner-reviewed input, not browser-selected runtime authority.
- `revoke({accountUserId,expectedRevision,requestId,reason})` appends a revoked revision with binding.revision advanced; it never deletes previous evidence or releases historical identity claims.
- `inspect(accountUserId)` requires current owner authority and returns the latest reviewed receipt or null, including revoked status.
- `approvedAccount(accountUserId)` requires the exact current Clerk customer and returns only the current reviewed `{binding,pricelistId}`, or null for missing/revoked mappings. This is the protected runtime callback, not an instruction to expose native identifiers through a public JSON route.
- `capture(accountUserId)` has the same customer/receipt checks but requires an active mapping, otherwise MERCHANDISE_MAPPING_REQUIRED. It returns `{approvedAccount,guardStatement}`. The statement captures the exact history signature and latest paired payload. Command must execute it before/after protected writes in their atomic batch and immediately before native requests, with current Clerk identity checks in its wrapper. Neither the callback nor guard proves native/provider state.

Owner writes return `{revision,status,replayed}`. requestId is 12–128 ASCII letters/digits/underscore/hyphen and unique within account history; reason is 8–400 characters with no controls. Only an exact latest request by the same current owner can replay; stale or changed requests fail. Input is copied before awaiting owner lookup. Lost acknowledgements recover only the exact paired revision; concurrent exact retries may recover one receipt, while conflicting writes have one winner.

## Durable authority and identity claims

Each revision is a canonical JSON payload with SHA-256, previous SHA, deterministic account/revision event ID, actor Clerk account/email, review reason and timestamp, in a paired audit/outbox receipt. Atomic guards enforce active owner membership, unchanged history, and complete receipt pair. Reads validate every retained revision and then guard the captured state. History is limited to 1,000 revisions: provisioning stops at 999, reserving revision 1,000 for revocation.

Native partner and shipping-partner IDs share one protected identity namespace: either cannot appear in another account's historical mapping. Stripe customer IDs likewise cannot move between accounts, including after revocation or later replacement. Atomic claim checks prevent concurrent cross-account assignment. This intentionally does not provide a customer-transfer workflow.

The topic `tngo.odoo.merchandise.account-mapping.inactive` is inert. A reviewed mapping is not proof that a native customer, price list, provider, payment method or Stripe account is valid. The fixed runtime must still independently validate native/provider metadata and business records. No credentials, provider configuration, native actions or automatic activation are introduced.

## Verification

23 focused registry tests pass, including scope/owner checks, request mutation, exact/stale replay, lost acknowledgement, missing receipt rollback, current-owner loss, historical and concurrent identity claims, revoked customer reads, final captured guards, and the 1,000-revision boundary. Seven actual installed Miniflare/workerd local D1 checks cover rollback, recovery, production audit immutability, owner revocation, persistent claims, cross-account concurrency and captured-guard rejection. All mappings/native IDs are synthetic reviewed fixtures. The first acceptance script syntax failure and corresponding canonical lint failure are preserved separately from corrected passes. Full canonical results are recorded separately; native/provider verification and HTTP/runtime integration remain Command-owned.
