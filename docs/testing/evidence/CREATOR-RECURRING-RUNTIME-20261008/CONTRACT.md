# Fixed Creator recurring observation runtime

`createCreatorRecurringNativeRuntime({db,getApiKey,fetch?,timeoutMs?})` composes the existing native recurring JSON2 transport, exact native reader, committed provider source and protected mapping service. It exposes only `observeOwner(subscriptionId,expectedMappingRevision)` and `observeAccount(subscriptionId,expectedMappingRevision)`.

The integration caller supplies trusted server dependencies and a primary D1 session. This module does not discover credentials, activate a route, provision a mapping, select native IDs, or accept arbitrary destinations/models/methods. Dependencies are captured at construction. Every observation requires a current Clerk session and the same bound identity before credential access, native requests, response acceptance, database batches and final return. Owner mode also requires the existing owner membership checks. Account mode can observe only its mapped subscription.

The existing transport fixes `https://tngo-tv.odoo.com/json/2/<approved-model>/read`, one mapped ID, exact field sets, company 1, website 1, active_test false, POST/no-store/no-redirect/credentials omit, a bounded timeout and at most 32 KiB of response. The runtime copies each internally generated request before asynchronous credential access. The reader keeps org_tngo, test mode, USD 100 monthly, one service line, no tax and no automatic native payment token; it reads all native evidence twice and checks the current mapping. Existing source/mapping guards remain inside the atomic paired observation receipt write and replay acceptance. Return values disclose only observed/replayed/disposition status, not native IDs or credentials.

## Evidence boundary

Saved metadata from `CREATOR-NATIVE-SUBSCRIPTION-CONTRACT-20261008` is retained unchanged. It documents selected fields on sale.order, sale.order.line, sale.subscription.plan and product.template. The coverage inventory in this directory identifies those exact artifacts and hashes. The product template evidence is not a new product.product business-record read. The selected documents do not establish every base/custom field or any native Enterprise business record.

No Enterprise sale_subscription execution runtime or native lifecycle acceptance is established by this increment. Native create, renewal, cancellation, automatic billing, access grants, publication, and provider activation remain unsupported here. Missing plans/fields or changed scope fail closed; the runtime does not invent a schema, fall back to invoices, or treat a synthetic row as native lifecycle proof.

## Verification

15 new runtime tests plus 46 existing reader/mapping cases pass (61 total). They cover protected identity, immutable configuration, revocation, current mapping, missing Enterprise contracts, foreign company, amount/token policy, repeated-read change, sanitized HTTP/JSON failures, bounded stalled-body timeout, and lost observation commit replies. Native JSON2 responses are injected synthetic fixtures. Five checks use actual installed Miniflare/workerd local D1, production audit immutability, paired writes/replay, owner and mapping revocation, and lost acknowledgement recovery. No native tenant, live D1, provider, credential/configuration or browser activation was performed. Full canonical results are recorded separately.
