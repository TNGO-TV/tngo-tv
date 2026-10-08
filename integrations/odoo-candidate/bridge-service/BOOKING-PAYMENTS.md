# Protected booking payment bridge

This extends the existing manual VPS bridge pattern with a fixed booking payment handoff. The tested Node runner calls the actual native Odoo reader/closed JSON2 transport, the actual application service and existing0061 ledger. The Odoo key remains in the protected VPS reader. Existing Worker Stripe test credentials remain in the Worker. No listener, scheduled job, credential provisioning, native business write or live activation was performed.

## Concrete runtime

- Build with: node scripts/build-booking-payment-bridge.mjs
- Entry point: .sites-runtime/booking-payment-bridge/booking-payments.mjs
- Explicit arguments: --origin, --booking-id, --mapping-file; optional --token-dir and --journal-dir.
- Accepted origins remain exactly https://tngo.tv and https://tngotv.com; redirects are refused. Current production is tngo.tv.
- A future explicitly operated invocation reads an owner-installed private mapping, uses fixed commerce-token from the existing protected bridge token reader, and uses the existing fixed readVpsApiKey callback. There is no API key/token value flag or environment credential override.
- The source-only matching app capability is TNGO_ODOO_COMMERCE_TOKEN. Root owns its binding and the HTTP route; no secret value was created or installed here. Catalog/CRM credentials retain their scopes.
- Private mapping JSON is exactly {schemaVersion:1,companyId:1,websiteId:1,mode:"test",mappings:[BookingPaymentMapping]}. The shared parser defines every required mapping field. Duplicate booking/event/native-booking identities, extra fields, foreign tenant, invalid subjects and malformed IDs fail. The process-owned file must be0600, its final directory0700, and ancestors safe; no permissions are repaired.
- Native appointment mapping is reconstructed from the fresh app-committed0056 source, never from browser identity or arbitrary CLI native IDs.

## Closed application protocol

The shared root HTTP handler calls createBookingPaymentBridgeService({db}).handle(body), with primary D1, dedicated commerce authorization and32KiB body limit. That service imports the existing retrieveStripeTestObject for Worker-side proof. Tests inject synthetic provider transport only.

1. read: {operation:"read",bookingId}
   Returns exactly {schemaVersion:1,bookingId,bookingVersion,bookingSourceSha256,expectedFinancialSequence,source}. The source is the paired committed native booking receipt.
2. payment-proof: {operation:"payment-proof",schemaVersion:1,bookingId,bookingVersion,bookingSourceSha256,expectedFinancialSequence,mapping,providerProofRefs:{paymentIntentId,refundIds}}
   Requires current source/sequence and exact account/instructor mapping. First use atomically binds that mapping in immutable paired audit/outbox evidence; subsequent changes fail. Only fixed test PI/Charge and up to20 selected Refund objects are read. Response is exactly {intent,charge,refunds}, each containing only required proof fields. No secret, metadata, arbitrary path/model/method or raw provider body passes through. Current source/financial sequence and mapping are checked after provider reads.
3. observe: same exact source/sequence/mapping fields plus operation:"observe", observation and providerProofRefs. Proof refs are null for pending; paid evidence requires exact PI and all refund IDs (up to100). The Worker independently rereads the proof, requires exact gross/paid/refunded/disputed reconciliation, then commits through the existing0061 service with expected booking/source/financial sequence. The receipt is {accepted:true,bookingId,observationId,replayed:boolean}.

Only the authenticated VPS capability may speak this protocol; a browser cannot install mappings or assert payment. The protected VPS mapping is the explicit identity authority for first linkage, cross-checked against app source/native ownership. No automated discovery guesses the Stripe customer, native booking, product or currency.

## Durability and retries

The existing private atomic file store supplies the exclusive writer lock, fsync and atomic replacement. A per-booking journal binds schema/origin/booking identity. It stores the exact pending observe envelope before sending. Loss of acknowledgement retries that envelope without rereading native data. Pending mapping substitution, malformed journal, origin conflict and incomplete receipts stop without rewriting history. No stale lock is cleared automatically.

The app checks current booking version/hash and expected financial sequence inside the final ledger mutation. A verified historical matching receipt may acknowledge a retry without changing a newer disputed/refunded state. Uncommitted observations older than15 minutes expire; recovery of already committed evidence does not require fabricating a new observation timestamp. An existing same-snapshot observation is a replay. Financially changed snapshots append immutable observations.

## Evidence and limits

BOOKING-PAYMENT-BRIDGE-20261008 preserves102 passing focused tests with zero skips under the reserved non-live private test root, type-check/lint, compiled Node smoke acceptance and application build. The real group-writable development checkout correctly fails the private-storage guard. Synthetic private files in the separately reserved0700 root pass; live keys and journals were never accessed by these tests.

Default canonical test runs without TNGO_BRIDGE_TOKEN_TEST_ROOT skip the opt-in real-file positives; set that variable to the existing safe non-live root to repeat them. The always-on unsafe-ancestry and virtual token tests remain.

This is implemented and isolated-tested source. Root integrates the actual HTTP route/binding and verifies the combined application. No installed commerce token, populated live booking mappings, real Stripe extension or scheduled native synchronization is claimed. No Odoo addon or hosting migration is assumed. Instructor monthly fee0,18% gross policy, unpriced/null data tariff and separate person-verification policy remain unchanged.
