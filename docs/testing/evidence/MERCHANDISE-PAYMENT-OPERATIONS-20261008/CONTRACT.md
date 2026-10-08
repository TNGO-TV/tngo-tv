# Merchandise payment operation journal

Implemented locally, test-only, fixed organization org_tngo/company 1/website 1. No deployment or real provider transaction acceptance is claimed.

## Server interface

`createMerchandisePaymentOperations({db, adapters, now?})` requires a scoped current Clerk account for every method. Injected adapters are protected server configuration, never request-supplied native/provider IDs.

- `binding(account)` returns the exact `MerchandisePaymentBinding`: accountUserId, companyId, websiteId, mode, currency, partnerId, shippingPartnerId, providerId, paymentMethodId, stripeAccountId, stripeCustomerId, publishableKey and revision. The revision must change with protected binding changes.
- `buildPreparation(account, source, binding)` is read-only and returns `{preparation,stripeAccountId,stripeCustomerId}`. Command composes its fixed native gateway builder and protected payment method. The accepted result is persisted once, before effects, and never recomputed on uncertainty.
- `prepare(preparation)`, `claim(processing)`, and `process(processing)` use the frozen native adapter contracts. The journal copies inputs, fixes request identity, and checks exact result shapes. Native/provider replay guarantees remain the responsibility of these fixed adapters.
- `begin(account,{orderId,expectedOrderVersion})` persists the accepted source, exact preparation and protected binding with paired audit/outbox evidence. It creates one retained operation per order and returns `{operationId,orderId,version,phase,pending,mode}`.
- `get(account,operationId)` returns only that projection, including a pending flag for an uncertain attempt. It does not refresh native state or return identifiers/secrets.
- `advance(account,operationId,expectedOperationVersion)` performs one step: accepted -> native_prepared -> claimed -> processed. It durably leases the attempt first, then writes result IDs and phase with paired receipts. Each write increments version. Clients must refetch after uncertainty. A 120-second active lease blocks overlap; expired leases can retry only the immutable original request/native key. A processed replay invokes the native process adapter's receipt lookup to recover a fresh transient response.
- `completion(account,operationId,expectedOperationVersion)` is **private server composition only**. It returns `{processing:{preparation,transactionId,stripeAccountId,stripeCustomerId},paymentIntentId}` only for a current, unleased, processed operation after final database guards. It must never be serialized as a public API payload. Command may use the ID to validate transient PI/secret pairing and compose the authoritative native completion adapter.

`completionGuards(account,operationId,expectedVersion)` is also private server-only. It returns `{sourceOrderVersion,statements}` after the same completed-operation validation. Command must prepend both assertions to its atomic independently verified paid-order transition batch; the source must still be the accepted quoted order and the processed operation must still be exact. No post-paid relaxation is provided.

`advance` includes `payment:{clientSecret,publishableKey,status,returnUrl}` only after verified processing, durable result receipt, and final source/binding checks. The native return URL is the Odoo Stripe callback and is not a hosted checkout URL or an app return URL. HTTP composition must use private/no-store responses and a separately validated same-origin application return URL. Neither the browser nor this journal marks an order paid.

`merchandisePaymentDeliveryConfirmation(source)` is exported from the source module as a pure async calculation of the exact applied shipping `{operationKey,requestSha256}`, or null for a delivery-free source. Command can pass it to the gateway builder without duplicating hashing. It consumes an already receipt-verified source supplied to the protected buildPreparation adapter.

## Persistence and integration

Reserved migration `0066_merchandise_payment_operations.sql` is additive. Command owns registration, schema/meta and migration rehearsal. Source/order quote/version, exact applied delivery and their receipts are guarded in each atomic journal batch. The accepted preparation, binding and original source are immutable; IDs cannot change once assigned; phases cannot skip/backtrack; deletion and incomplete leases are rejected. Audit/outbox use an inactive topic with matching payload hash and versioned ID. Client secrets, callback URLs and raw adapter errors are excluded from durable writes.

Current-source guards intentionally require the original quoted order with no checkout or settlement. Command must gate legacy checkout/delivery/refresh while an operation is active and own a guarded transition plus linked receipt before order state changes. Resuming final completion/settlement after that transition needs exact scoped linkage to the processed operation and accepted source; relaxing the source guard alone is not safe. Native final completion, authoritative paid settlement, HTTP/UI composition, browser payment and actual tenant/provider acceptance remain separate integration work.

## Verification scope

Focused tests use SQLite with injected native effects, including lost replies, lost local commit acknowledgements, source/binding races, paired receipt rollback, concurrent leases, stale workers, account isolation, immutable database constraints, transient secrets and protected completion lookup. The acceptance script uses installed Miniflare/workerd local D1 with copied production table/index/trigger definitions and synthetic native/provider effects. No credentials, live D1, native tenant or Stripe network calls are used.
