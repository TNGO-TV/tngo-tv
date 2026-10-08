# Owner-reviewed refund journal

`createMerchandiseRefundOperations({db,adapters,now?})` composes the actual owner-only local paid source and immutable journal with protected adapters `readSource(input)`, `claim(request)`, and `process(request,childId)`. Capture these dependencies in server composition. No HTTP route, scheduler, credential loader, native installation or runtime activation is included.

Methods:
- `begin(accountUserId,{orderId,expectedOrderVersion,amountMinor,requestId,reason})`: derives the sole verified invoice from the local paid settlement. Persists exact review, local source, approved binding, native request and bounded reader evidence with paired audit/outbox receipts before a native write. Native reader evidence input digest and local prior-refund/credit totals must agree.
- `get(accountUserId,operationId)`: current active-owner and exact mapping/paid-source check, then returns the bounded projection.
- `advance(accountUserId,operationId,expectedVersion)`: one retained phase attempt after an atomic120-second local lease; `reviewed` claims, `native_claimed` processes, `provider_observed` re-observes by the same native process contract. Exact committed native child precedes any process.

Projection: `{operationId,orderId,version,phase,providerStatus,pending,mode:"test"}`. The request, source and native/provider IDs stay private. `pending` describes retained uncertain/in-flight lease, not provider status. No secrets or raw provider errors enter the journal.

Phases remain separate from provider status. Provider success does not imply credit/reconciliation completion. Pending, requires_action, failed, canceled and accounting-pending succeeded operations retain the one-unresolved-order hold. There is no callable `accounting_verified` transition in this increment. Future accounting completion requires the separately verified exact credit contract and one atomic journal/order transition; the reserved schema fields do not establish acceptance. Post-accounting late-failure reconciliation also awaits that composition.

Unknown native outcomes preserve the lease and immutable request/key. After lease expiry, a current owner may retry the same request/child; the native action owns its retry deadline and provider idempotency window. No local timestamp is presented as the native deadline. Lost local replies recover only the exact committed paired receipt. Fresh ownership, mapping and source guards run around dispatch and result writes; result objects are copied immediately. A different current authorized owner can resume with updated_by actor while reviewed_by and original source actor remain immutable.

Migration0067 and schema parity are Command-owned prerequisite40799094; owner capturef46f3c33; paid local source2bf7bc47; native reader43f23ddb; transport273d5217. The reusable fixture is `tests/support/merchandise-refund-operation-fixture.mjs`. Its SQLite/registry/paid-source/journal code is real; readSource/claim/process effects are explicitly synthetic. The acceptance script uses actual installed Miniflare/workerd D1 with these synthetic adapters.

Focused validation:32 journal checks plus19 owner/local-source checks=51pass. Actual local D1:8 checks passed. Types/lint passed. Initial failed fixture syntax log is preserved under `.sites-runtime/merchandise-refund-operations-first.log`; it was corrected before final validation. Full repository verification and VPS restore receipt follow in VERIFICATION.md. No production access or deployment.
