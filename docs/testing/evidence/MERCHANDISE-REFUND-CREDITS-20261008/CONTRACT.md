# Explicit owner credit review service

`createMerchandiseRefundCredits({db,refunds:{captureCredit},source,native:{claim,apply},now?})` composes real retained refund authority, Templates credit preview/prepare and private native credit claim/apply. It installs no runtime, credentials, HTTP route or scheduler.

- `preview(account,refundOperationId,expectedRefundVersion)` returns `{refundOperationId,refundVersion,preview}` with invoice display information and opaque HMAC line keys. Native selectors are not accepted from browser input.
- `begin(account,refundOperationId,expectedRefundVersion,{requestId,reason,allocation:CreditAllocationReview})` commits one immutable request per refund before native claim. Source re-read/fingerprint, explicit allocation review digest and full original refund request must match.
- `get(account,creditOperationId)` returns the current owner-only projection.
- `reviewDraft(account,creditOperationId,expectedVersion,{snapshotSha256,requestId,reason,reviewed:true})` records a separate immutable human review event for the exact committed draft snapshot.
- `advance(account,creditOperationId,expectedVersion)` uses a persisted120-second lease for one native step: request_retained claims, draft_claimed refuses advancement until reviewDraft, review_approved applies, applied replays the retained result without another native call.

Projection: `{creditOperationId,refundOperationId,orderId,version,phase,pending,providerStatus,requiresDraftReview,mode:"test",draftReview?:{snapshotSha256,snapshot}}`. The complete draft accounting array is owner-only review data. No public customer endpoint is added.

The private parent `captureCredit(account,refundOperationId,expectedVersion?)` reuses the original paid-order source pin and exact latest parent refund receipt. It returns immutable economic identity, current parent version, retained request/result, active actor and atomic guard statements/assertCurrent. An unchanged refund may be reobserved at a later parent version; that does not rebuild the credit request. Provider failures can be shown in get but block new credit effects. Different current active owners may recover/approve; original allocation actor and explicit approver remain immutable.

Each stage retains paired audit/outbox receipts and atomically guards the predecessor pair, parent pair, paid source, checkout receipt, owner and mapping. Lost native replies preserve uncertainty and retry the same request/credit/snapshot after lease expiry. Lost local acknowledgements recover only the exact attempted receipt. Native claim requiresReview=false is not interpreted as approval; a new local claim refuses it.

The service never writes0067 reserved credit fields or transitions the paid order/refund to accounting_verified. Applied means native application was retained, not final accounting acceptance. Exact independent accounting verification, atomic finalization, finalized historical capture and late-failure handling remain separate work. The original unresolved paid-order source pin is preserved.

Dependencies:0068 schema9626bb00, Templates preview6450ab71, nativecredit30e5634a, fixedcreditreadsa80e71bf, refundreceiptguard3e3e710e, checkoutreceiptguard9ec16426. Focused credit/refund/transport/predecessor suite82passed; actual local Miniflare/workerd D1 tenchecks passed; types/lint passed. The reusable fixture is tests/support/merchandise-refund-credit-fixture.mjs; authority and journals are real SQLite/D1, native preview/claim/apply effects are synthetic. No real native/provider action or deployment claimed.

## Private applied bundle capture

`captureApplied(account,creditOperationId,expectedVersion?)` is private server composition only. It returns `{creditOperationId,creditVersion,refundOperationId,refundVersion,sourceOrderVersion,bundle:{request,result,review,approvedRefund},bundleSha256,actor,guardStatements,assertCurrent}`. The bundle digest covers the complete bundle, without future priorCredits input. Validate independent accounting with `{...capture.bundle,priorCredits}` and bind its proof to the same retained inputs before any final transition.

Capture requires applied/nonleased credit, current succeeded refund, exact approved snapshot/result identities, active owner/mapping and both latest journal receipt pairs. Prepend its guards to the caller's atomic batch; assertCurrent detects source drift around external proof. It preserves original unresolved paid-order pinning and cannot read finalized historical credit operations after their paid-order version changes. A separate finalized/historical capture remains required for priorCredits and late-failure work. No HTTP exposure or automatic accounting transition is added.

Nine applied-capture checks plus37credit lifecycle checks passed; actual local D1 acceptance now has eleven checks including applied bundle/atomic caller guards. Initial typecheck found callback narrowing of a non-null capture; the alias correction preserves runtime behavior and the original diagnostic is retained. Full verification follows in VERIFICATION.md.
