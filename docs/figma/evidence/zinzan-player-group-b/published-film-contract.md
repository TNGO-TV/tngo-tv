# Published-film shopper contract

This is the proposed server interface for ordinary merchandise, including the fishing float and fragrance examples. TNGO authorizes member playback. Tank owns the active channel/store binding. Zin.Zan owns published shopping moments, cart state and checkout transitions. The member player renders the server's response.

| Operation | Required request and authorization | Required result |
| --- | --- | --- |
| Resolve binding | TNGO authenticates the member, loads the published film and derives its channel from that record. TNGO calls Tank with its service identity and that channel. | The existing binding read returns `binding_id`, `channel_id`, `slug` and `approved_at`. Tank/Zin.Zan must resolve the current store and authorize the film under the binding. A missing, disabled or superseded binding yields shopping unavailable. |
| Read timeline | TNGO sends the authorized film ID and binding ID server-to-server. The service verifies that the published asset and reviewed timeline belong to this film and active store. | A film ID or immutable asset revision, timebase in milliseconds, start/end times, timestamped normalized source-space bounds and visibility, stable product IDs, display name, image, amount and currency. Empty moments are a valid result. The player uses the source clock. |
| Add to cart | TNGO resolves the member's opaque cart session. It forwards the product/variant ID, quantity and retry key under the same binding and store. The service checks current availability and rejects stale or cross-store sessions. | A store-scoped cart handle, cart revision, confirmed line ID, product/variant ID and accepted quantity, or a typed error. Retrying the same operation must return the original confirmation. The UI shows Added only after a matching confirmed line. |
| Obtain and perform the next action | TNGO requests the current checkout state for that cart revision. It forwards only an action returned for this member and cart. The service rechecks authorization and the current revision at submission. | A typed state (for example, shipping details required, ready, unavailable or complete), permitted action ID, required input schema, and any expiry. Submission returns the updated revision and next state, or an explicit refusal or retry result. A bare HTTP 409 with `checkout_steps` cannot drive this interaction. |

TNGO verifies origin and member session on writes. Store credentials, service tokens and private tenant resolution stay on the servers. The browser receives display data, an opaque session reference if needed and the actions it can present. A channel slug, public landing URL or client-supplied store ID is insufficient authorization.

**Evidence boundary.** A prior local TNGO-to-Tank test exercised the binding read with PostgreSQL and a rebind. The Group B disposable Worker serves a published film and issues a playback signature. Its browser fixture supplies the HLS bytes, timeline and shopper/cart responses. The five checkout presentations open independently. End-to-end acceptance needs an authorized published film, a current service-resolved binding, a matching service timeline, a confirmed cart line and a server-permitted transition. [Prior binding proof](https://github.com/TNGO-TV/tngo-tv/pull/285#issuecomment-7355586133)

## Redacted non-production service receipt

| Boundary exercised | Observed response |
| --- | --- |
| TNGO disposable Worker and migrated D1 | The account access request returned 401 as guest and 200 as the signed-in Viewer. The published checker film joined to one channel by its stored channel ID. Its playback endpoint returned 200 with a manifest URL for both callers because the film is a public preview. Account authentication alone does not establish shopping authorization. |
| TNGO server binding client → Tank HTTPS and disposable PostgreSQL | Used that same database-derived channel in the Tank service test. TNGO read the current binding after rebind, matched its ID and returned unlinked for a separate channel. The binding test passed. Tank revision `5e01d9c9`. |
| Zin.Zan local Worker and disposable D1 | Published a separate ordinary fragrance film against the offline upstream adapter. The reviewed timeline returned 200 with the fragrance SKU. A fresh cart session accepted one unit. An identical add with the same retry key returned 200 and quantity **2**. Reading the cart confirmed quantity **2**. The cart response supplied no typed next action. Zin.Zan Mux candidate `166409a3`. |

The first two rows share the TNGO film’s channel. The fragrance service test uses its own catalog and shopper context. These are separate publications. No browser received shopper credentials in the service probe.

| Owning repository | Operation still needed |
| --- | --- |
| Tervory-AI/tervory-tank | Authorize TNGO to obtain store-scoped shopper access for the published film under the current channel binding. The binding lookup returns binding ID, channel ID, slug and approval time. It supplies no usable downstream shopper authorization. |
| Tervory-AI/tervory-zinzan | Accept that binding-scoped server authority for the film timeline and cart. Deduplicate a cart mutation by store, cart and retry key and replay the original confirmed line. The current add increments quantity on conflict. Expose the permitted next action for the current cart revision before any checkout side effect. |
| TNGO-TV/tngo-tv | Join member authentication and film-derived channel resolution to these service operations in the member player. Return only display data and permitted actions. The existing checker timeline and cart adapter cannot establish this join. |

### Repeat on the reviewed cart fix

On December 3 the isolated fragrance test exercised the Zin.Zan Mux and reviewed #42 cart changes together (combined Git tree `2e1afe45f1bd27fbe7b1404372c4d6b88c09ed83`). The published timeline returned 200. The first add and its identical retry both returned 200 with identical confirmations, and a subsequent cart read found one unit. This supersedes the earlier quantity-two result. The test used the offline TNGO upstream adapter and a store-scoped test shopper session. The response supplied no typed next checkout action.

Tank still needs to authorize a downstream shopper for the member, published film and active binding. Zin.Zan needs to accept that authority for the timeline and cart and expose the permitted next action for the confirmed cart revision. Starting checkout to discover what is permitted would cause a side effect. The receipt contains no credentials. [Dependency on #285](https://github.com/TNGO-TV/tngo-tv/pull/285#issuecomment-7375569541) · [Reviewed cart change](https://github.com/Tervory-AI/tervory-zinzan/pull/42)

### Same-film service run with the revision-scoped checkout action

The signed-in checker opened one published fragrance fixture on the member FilmPlayer. The TNGO Worker returned 401 to the guest account request and 200 to the member. The server harness read the published film’s channel from migrated TNGO D1. The same film appeared in the channel listing and received signed playback from TNGO.

| Service that answered | Observation |
| --- | --- |
| TNGO Worker and D1 | Member account, published channel listing and playback returned 200. The identity provider and film bytes were local fixtures. |
| Tank FastAPI and PostgreSQL, `5e01d9c9` | The authenticated service lookup returned the active binding for the database-derived channel. During publication and timeline reads, Zin.Zan’s signed tenant lookup resolved the same channel through Tank’s actual agent route. The test supplied the store owner to set up the binding. |
| Zin.Zan Worker and D1 | The Mux and shopping revisions were exercised together on tree `0d04ade57be60d4e0c27fa4614f524ac8a87b614`. The reviewed timeline supplied the fragrance SKU. Add and same-key replay both returned 200 with identical one-unit confirmations at revision 1. The server emitted `start_store_checkout` for that revision. Submitting the action twice returned 200 and the same checkout. A fresh cart read confirmed one unit. |
| Storefront | An offline Shopify adapter answered stock and unpaid checkout creation. No merchant order or payment was submitted. |
| Independent tenant | A second installed store authenticated successfully and opened its own cart. Its timeline request for the fragrance film returned 404 and its attempt to add to the first cart returned 403. |

The harness routed the service requests over loopback and supplied the primary store’s shopper credential server-side. Tank’s channel binding read returned only binding ID, channel ID, slug and approval time. The run therefore covers the same film across three real local services with a separate store credential. The remaining gate is Tank-issued shopper authority for the member and active film binding, accepted by Zin.Zan, including an unrelated-binding denial with that authority. The browser and receipt held no shopper credential. [Tank coordination](https://github.com/Tervory-AI/tervory-tank/issues/1285) · [Zin.Zan service change](https://github.com/Tervory-AI/tervory-zinzan/pull/42)
### Reviewed fragrance film through the delegated shopper contract

The signed-in Chromium request used the member shopping route on the disposable TNGO Worker with migrated D1. Guest account access returned 401. Member access, the published listing and signed playback returned 200. The member server checked playback again and derived the channel from the film on each operation. No shopper key or Tank grant reached Chromium.

Tank FastAPI and PostgreSQL at `c1d58a1dd9a63260e5a7c824e8f5f8aadf952e56` resolved the active binding and issued fresh single-use grants under the TNGO service bearer and a signed member assertion. The Zin.Zan Worker consumed each through the signed edge verifier, rechecked the published film and read the reviewed fragrance SKU. These operations used loopback routing to the three services. Identity provisioning and film bytes were fixtures. The offline Shopify adapter answered stock and unpaid checkout creation.

| Operation on the same film | Result |
| --- | --- |
| Authorized timeline | 200 with the published film ID and reviewed fragrance SKU |
| Two concurrent adds with the same mutation key and distinct grants | Both 200 with identical confirmations, quantity one and revision one |
| Retry with fresh authority and the original key | 200 with the original receipt |
| Substitute an unrelated binding ID in fresh timeline and add grants | Both 403 |
| Repeat with valid grants issued and consumed for a second enabled, installed store | Timeline and add both returned 404 for the original store’s film. The original cart stayed at quantity one. |
| Submit the offered `start_store_checkout` for revision one and repeat with fresh authority | Both 200 with the same unpaid checkout |
| Read the authorized cart after these operations | 200 with one line at quantity one |

The three-service journey exercised the member HTTP operation through Chromium. Focus, media-clock tracking and the Group B screenshots are separate playback checks. Head owns the Tank schema, migrations 0006 and 0007, merges and release. [Tank wire contract](https://github.com/Tervory-AI/tervory-tank/blob/c1d58a1dd9a63260e5a7c824e8f5f8aadf952e56/docs/zinzan-published-film-shopper.md)

The member endpoint is `POST /api/v1/official-channel-media/{itemId}/shopping`. A fresh authenticated request supplies one operation. Timeline and cart reads take only `operation`. An add takes `product_id` and an `Idempotency-Key` header. To submit the permitted action, send `operation: "checkout.submit"`, the exact returned `action` object and the corresponding add key. The member server chooses the cart, member, channel, binding and tenant. It obtains a new grant even when replaying a cart mutation.

TNGO calls the configured HTTPS `ZINZAN_SHOPPER_ORIGIN` at `POST /v1/zinzan/film-shopper/{operation}`. Zin.Zan consumes the Tank grant and validates the current film, scope and ordinary cart confirmation. The browser uses its TNGO session and receives only the operation result. For the service run, the Zin.Zan Mux and shopper candidates combine to tree `5ed9d13cb207a9115c67afcd6bf06e8cb609260f`. The transport adapter changed local routing and used the offline storefront. [Service candidate](https://github.com/Tervory-AI/tervory-zinzan/commit/6024ddaf95b818c5f70962b83dca5ac766dd332f)
