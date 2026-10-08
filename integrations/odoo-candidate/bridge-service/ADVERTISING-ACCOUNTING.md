# Advertising accounting bridge

This is source for the existing Odoo Online 20 tenant and existing Worker. It activates no service, credential, invoice, native order, payment, placement or payout.

## Application composition

The owner HTTP factory accepts queueEnabled: true only when the distinct protected commerce capability is configured. Verified customer identity and current database owner membership remain required. Link/reconcile save paired audit/outbox evidence and return {requestId,status:"pending",replayed}; this is not accounting success.

The owner dashboard adds requests: {records,hasMore}. Each record contains requestId, contractId, action, headline, messageVersion, requestedAt, status ("pending" or "completed") and eventual observationId. Sponsor dashboards retain their own existing private financial projection. Command owns the actual internal HTTP entrypoint, configured queue composition and pending/completed UI.

createAdvertisingBridgeService({db,stripeRead?}).handle(body), in lib/server/advertising-accounting-bridge.ts, accepts exactly three operations. The route/client limit bodies to 32 KiB.

- Read: {operation:"read",requestId}. Returns schemaVersion:1, requestId, requestSha256, action, contractId, nativeOrderId, expectedFinancialSequence and source.
- Proof: {operation:"payment-proof",requestId,requestSha256,mapping,providerProofRefs}. Returns only selected intent, charge and refunds fields, with no raw provider body, client secret, metadata or billing details.
- Observe: adds observation to the proof envelope. Unpaid observations require null proof refs. Paid observations require exact PI/refund IDs and fresh independent Worker proof. Returns {accepted:true,requestId,contractId,observationId,replayed}.

No operation accepts a native model/method, provider path, arbitrary URL, owner email or browser authority flag.

## Authority and evidence

The owner request fixes the exact reviewed source, sponsor account/channel, native order and expected financial sequence. The VPS never constructs a Clerk identity. The Worker resolves paired request evidence and rechecks the actual request owner's current organization membership before proof and financial writes. First linkage rechecks current publication review, sponsor and source; historical reconciliation can continue after creative withdrawal without republishing it.

Protected sponsor mapping is bound immutably per contract by paired receipts; existing contract mapping must match. Tenant is org_tngo, company 1, website 1, test mode. Real two-decimal native currency/gross/tax amounts remain authoritative; no new pricing, tariff or exchange rate is invented.

Native provider selection uses actual active/code fields. Stripe independently proves test mode using livemode:false. Native payment reference must match the PaymentIntent description. Every native negative refund binds to one independently read positive Stripe Refund with exact PI, Charge, amount, currency and successful status. Duplicate references reject. Repeated native/provider reads detect observed sequential drift; they do not claim native transaction atomicity.

New requests cannot reuse the previous accepted snapshot as fresh proof. Exact completed requests recover historical acknowledgement without rewriting the latest state. A lost response keeps the exact pending VPS envelope. Recovery of an already committed new sequence requires exact observation fields, including observedAt. Changed source/mapping/sequence, malformed journal and expired uncommitted evidence fail closed.

## VPS runner

Build with node scripts/build-advertising-accounting-bridge.mjs.
Output: .sites-runtime/advertising-accounting-bridge/advertising-accounting.mjs.

Allowed paired flags are --origin, --request-id, --mapping-file, and optional --token-dir/--journal-dir. Origins are exactly https://tngo.tv or https://tngotv.com, and the only app endpoint is /api/internal/odoo/advertising-accounting.

The explicit private mapping file is:
{schemaVersion:1,companyId:1,websiteId:1,mode:"test",mappings:[AdvertisingSponsorMapping]}.
It is capped at 100 unique account/channel pairs and 128 KiB. Each mapping fixes native partner/product/currency and Stripe customer. File mode must be 0600, regular, same-owner, one link, non-symlink, under a 0700 same-owner final directory and safe root/owner ancestors. The reader never creates or repairs the mapping file.

The runner uses the existing protected VPS Odoo key callback and separate fixed commerce-token file. Odoo key stays VPS-side; Stripe key stays Worker-side. No key is accepted through request body, CLI value or source. Default journals use ~/.tngo-odoo/bridge/advertising-accounting/<requestId>; existing file-store locks and atomic state writes serialize each request. Build starts no listener, scheduler or job.

Tests use synthetic native/provider transport and a separate safe synthetic filesystem root. No live mapping/token, credential copy, native business call or activation occurred. Unconfigured app composition remains unavailable and never reports queued success. Command must integrate route/UI and verify their pending-to-completed journey before complete technical acceptance.
