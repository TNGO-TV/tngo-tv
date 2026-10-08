# Next15 full acceptance matrix - 8 October2026

Original scope preserved; all original tasks open until closure criteria pass. New-phase deployed=false.

Snapshot: 2026-10-08T03:56:53.790385+00:00

Combined VPS verification:1,295passed,10skipped,0failed; type/lint/build pass. Five capacity browser journeys pass. No original task is declared fully closed.

1. Finish production/testing domain separation and service routing

Owner: Command

Closure criteria:
- Production, isolated testing and each approved service hostname resolve to the intended environment with valid TLS and no cross-environment secrets/data.
- Verify authenticated and anonymous routing, method handling, exact role boundaries, rollback and retained ownership.
- Resolve the tngotv.com provider association; finalise unresolved auth/billing and ads/cloud/operations/manage roles before activating them.

Current increment: Production studio/creators/brands aliases deployed and verified; separate owner-private test Site published. Full separation incomplete.

Evidence: worker/site-origin.ts; tests/site-origin.test.mjs; production fa140b55 / Worker6d07af63; FINAL-RELEASE-RECORD.md.

Checks: Existing route tests plus live HTTP/authenticated journeys passed. No new-phase host activation.

Status: Partial (published subset).

Open: Provider MCP-32603 on tngotv.com removal/refresh; specific host roles pending.

Original task closed:false

2. Finalise controls and permissions for the five shared templates

Owner: Templates + Command

Closure criteria:
- One reusable Brand, Creator, Instructor/Teacher, Business and Personal structure with approved colours, layout and responsive behavior.
- Real scoped edit/save/access actions for each template; no per-user forks, fabricated content, client-selected authority or cross-account leakage.
- Verify signed-out/member/editor/owner boundaries, denied/revoked roles, save conflicts, loading/error/recovery and mobile/keyboard journeys.

Current increment: Shared registry and authenticated template hub implemented; permission boundary tests pass. Complete five-template editor/publication coverage is still pending.

Evidence: 45a775b (integrated as7469903): app/account/templates, lib/domain/page-templates.ts, lib/server/page-template-workspaces.ts, tests/page-templates.test.mjs.

Checks: 7 focused tests, typecheck/lint passed; full template candidate has8 unresolved migration-chain checks pending central0050–0052 journal integration.

Status: Partial source integrated; not deployed.

Open: Remaining per-template functional depth and combined/browser acceptance.

Original task closed:false

3. Complete Brand’s four video sections and Premium 12+12 placements

Owner: Templates + Command

Closure criteria:
- Preserve four approved primary video sections, pairing distinct Featured/Product collections within their approved section as needed.
- Premium supports12featured plus12product placements from server-owned capacity; standard defaults remain explicit; client flags cannot elevate limits.
- Owner configuration is versioned/audited; save/publication/downgrade races preserve tenant boundaries and historical selections; controls and public player work end-to-end.

Current increment: Brand four-section public structure retained. Featured contains independent featured/product rails with server-owned Standard3+3 or Premium12+12 capacities, owner configuration UI, CAS writes, version guards and audited authorization.

Evidence: 27e36c9;741e654; candidate84292f1 held for correction. drizzle0051, lib/server/brand-capabilities.ts, app/api/studio/brand-capabilities, app/studio/brands/capacity. Central media c00d861 plus registered0050/0051 and exact schema parity.

Checks: 48 Brand/template cases,7 capacity security/database cases;5 actual-handler Chromium journeys including save/reload, conflict, revoked access, mobile/keyboard; full combined1295passed/10skip/0fail.

Status: Implemented, tested and integrated subset; not deployed.

Open: Finish exact four-section layout, combined migration chain and realistic edit/review/public journeys.

Original task closed:false

4. Complete standardised Creator pages and publishing

Owner: Templates

Closure criteria:
- Existing approved Creator identity, channel scope and shared template determine editable and public data.
- Draft/save/review/publish/withdraw use exact approved artwork/content revisions; unknown or unpublished slugs404; example structure preserved.
- No automatic verification or release; public DTO excludes private emails/keys/drafts; creator/editor/owner and revocation/conflict tests plus live-like journey pass.

Current increment: eccc0611 integrated asa3dc714: Creator draft/save, exact reviewed identity/artwork snapshot, owner publish/withdraw, scoped artwork and strict public DTO/page. No automatic identity verification or private-media release.

Evidence: app/api/brand-studio/channels/[slug]/creator-profile; app/api/studio/creator-public-profiles/[slug]; app/creators/[slug]; lib/server/creator-public-profiles.ts;0052_creator_public_profiles.sql; Creator checkpoint/review audit.

Checks: 38 lane-focused cases, full combined1295passed/10skip/0fail; ordered journal and populated migration/schema parity passed.

Status: Reviewed identity/profile implementation tested and integrated; not deployed; full Creator product remains open.

Open: Actual released film/series/Flares projection, complete Creator browser journeys and merchandise.

Original task closed:false

5. Complete Instructor/Teacher pages, courses and bookings

Owner: Templates + Commerce

Closure criteria:
- Shared instructor identity/profile and verified scoped course authoring; lessons, upload, review/release, learner enrolment/progress and recovery remain functional.
- Actual booking availability/reservation/cancellation and account-isolated records; no fake availability or success.
- No instructor monthly fee; booking data usage recorded with unset tariff clearly pending, never guessed; end-to-end author/instructor/learner tests.

Current increment: Existing Course Studio retained; shared template entry added. New booking workflow/public profile completion not delivered.

Evidence: Template45a775b; existing app/course-studio and Academy services; commerce policy candidate.

Checks: Existing release tests and owner Academy→Course Studio journey pass. New complete booking/profile acceptance pending.

Status: Existing learning deployed; new-phase scope partial/scaffolding only.

Open: Booking operations, instructor public/profile depth and negotiated data tariff.

Original task closed:false

6. Complete the shared Business page

Owner: Templates

Closure criteria:
- One approved Business structure using actual organisation/channel ownership, real persisted editable details and safe contact/merchandise/service links.
- Draft/review/publication controls and only reviewed public projection; no fabricated business identity or per-business custom design fork.
- Scoped access, private fields, save/recovery, mobile and public/private routing verified.

Current increment: Business entry exists in shared registry/hub; full Business persistence/public journey not implemented.

Evidence: 45a775b/7469903 shared registry and workspace controls.

Checks: Registry boundary tests only; this does not close the Business page task.

Status: Scaffolding integrated; not a completed Business product.

Open: Implement actual Business editor and reviewed public projection.

Original task closed:false

7. Complete the shared Personal page and privacy controls

Owner: Templates

Closure criteria:
- Real verified-account profile editing, persisted preferences, visible privacy choices and explicit opt-in publication only if designed/approved.
- Private by default; exact account isolation, no arbitrary public slug exposure, no accidental identity/email disclosure.
- Verify save/reload, stale writes, access revocation, privacy changes and mobile/error recovery.

Current increment: Existing private Community profile preserved and linked from the template hub. Unknown/public Personal slug routes fail closed.

Evidence: 45a775b; candidate84292f1; existing community-profile services/UI.

Checks: Existing privacy/CAS tests plus registry/slug cases. Full Personal template journey still needs acceptance.

Status: Private profile foundation and unknown Personal-slug protection integrated; full journey acceptance still open.

Open: Any future public Personal publication needs an explicit consent/publication record.

Original task closed:false

8. Finish Odoo record ownership and reliable backend synchronisation

Owner: Commerce + Command

Closure criteria:
- Company1/website1/TNGo identity is pinned; Shot Bonus stays isolated in the shared Odoo database.
- Native installed apps are mapped to actual integration contracts; stable external IDs, idempotency, retries, reconciliation, conflict handling and visible failures across selected records.
- Demonstrate a complete safely scoped test sync/roundtrip without granting learning/media access from unverified business data; record transport activation separately.

Current increment: Fresh secure read-only tenant audit confirms36installed of80application modules. Existing order/catalog/outbox contracts extended; no new live sync activation. Media worker now owns independent stable-ID transport/retry/reconciliation tests and improvements.

Evidence: 741e654 Odoo inventory and coverage; commerce candidate; existing Odoo source/bridge modules.

Checks: Live company/website/module read passed; commerce reports40focused tests. Real new transport roundtrip pending.

Status: Inventory and business source integrated; live new transport activation not performed.

Open: Production bridge credential/transport configuration and safely scoped end-to-end reconciliation remain to be evidenced; no new credentials inferred.

Original task closed:false

9. Implement18% gross-revenue accounting across every revenue stream

Owner: Commerce

Closure criteria:
- Integer minor-unit policy applies18% to the full approved gross basis for every revenue category without pre-deducting provider fees.
- Durable authoritative transaction evidence, idempotency, allocations, refunds/partial-refunds/disputes, reconciliation and audit must work across actual revenue adapters.
- Tax/currency/provider-fee handling is explicit and not guessed; balance/conservation, replay and cross-company/account tests pass.

Current increment: Universal policy and authoritative Academy Stripe-test accounting preparation implemented in candidate. Every category's live event adapter is not complete.

Evidence: lib/domain/commerce-policy.ts; owner commerce API/service candidate. Commerce0d3ac731 integrated as00765da; combined verification receipt in evidence/NEXT15-20261008.

Checks: Policy/refund/dispute/idempotency tests included in40focused passing tests; full verification in progress. Combined1277passed/10skipped/0failed, type/lint/build pass.

Status: Implemented foundation, not universally activated/accounted; not integrated/deployed.

Open: Complete adapters and end-to-end reconciliation for all revenue streams.

Original task closed:false

10. Implement Creator’s$100 monthly subscription and invoices

Owner: Commerce

Closure criteria:
- Creator subscription isUSD100/month in approved terms and account-isolated native subscription/invoice records.
- Test lifecycle covers initial setup, renewal, payment outcomes, cancellation, invoices, replay and access effects with explicit authority.
- No real charge, live activation or invented commercial terms; Odoo/Stripe test receipts reconcile.

Current increment: USD100monthly policy and billing-history groundwork implemented; full recurring subscription/invoice lifecycle not completed.

Evidence: commerce-policy.ts; app/account/billing and /api/account/billing candidate. Commerce0d3ac731 integrated as00765da; combined verification receipt in evidence/NEXT15-20261008.

Checks: Policy and exact-account billing tests passing; complete recurring lifecycle/provider test pending. Combined1277passed/10skipped/0failed, type/lint/build pass.

Status: Foundation only; not integrated/deployed or live activated.

Open: Creator test-only subscription/invoice/cancellation lifecycle in progress on commerce lane (0053 reserved); full provider/live activation not performed.

Original task closed:false

11. Implement Instructor deductions and per-booking data accounting, with rates unset until agreed

Owner: Commerce

Closure criteria:
- Instructor has zero monthly fee;18%gross deduction applies under the approved policy.
- Booking-linked measured data quantities and source identity are durable, account-scoped and replay-safe.
- Tariff remains null until negotiated; missing rates produce an explicit unpriced state, not zero-cost/fabricated charge; refunds/cancellations/reconciliation tested.

Current increment: Zero-monthly/null per-booking data tariff policy implemented. Complete measured booking-data ledger still pending.

Evidence: commerce-policy.ts and accounting candidate. Commerce0d3ac731 integrated as00765da; combined verification receipt in evidence/NEXT15-20261008.

Checks: Policy cases passing; actual booking usage/reconciliation acceptance not completed. Combined1277passed/10skipped/0failed, type/lint/build pass.

Status: Policy foundation only; not integrated/deployed.

Open: Negotiated tariff plus real booking/data metering workflow.

Original task closed:false

12. Complete merchandise ecommerce and isolated customer billing

Owner: Commerce

Closure criteria:
- Approved Creator/Instructor merchandise and books have native Odoo SKU/product/price/stock/order ownership and reviewed public/catalogue projection.
- Working cart/order/test checkout/invoice/refund/fulfilment journey with verified payment evidence and correct account/company isolation.
- No fake stock, invented price, live payment or entitlement shortcuts; complete recovery/security tests and browser acceptance.

Current increment: Server-authorized merchandise catalogue extension and account-isolated billing candidate implemented. Full store/cart/fulfilment journey remains.

Evidence: Commerce Odoo catalog modules; app/account/billing; existing validated catalogue contract. Commerce0d3ac731 integrated as00765da; combined verification receipt in evidence/NEXT15-20261008.

Checks: 40focused commerce/catalog/SQL tests pass. Complete shopper/fulfilment journey pending. Combined1277passed/10skipped/0failed, type/lint/build pass.

Status: Partial source candidate; not integrated/deployed.

Open: Full merchandise customer journey and native order/fulfilment roundtrip.

Original task closed:false

13. Complete Flares and approved advertising workflows

Owner: Templates + Commerce; Command integrates

Closure criteria:
- Reusable approved Flares/ad placements with actual draft/edit/rights/review/release/withdraw lifecycle and bounded placements.
- Only explicit reviewed campaign/media revisions can display or dispatch; sponsor disclosures and tenant permissions preserved.
- Verify customer/brand/editor/owner views, payment/accounting linkage where applicable and rejection/recovery; no automatic external sends.

Current increment: Existing approval workflows preserved. New Flares end-to-end implementation not yet delivered.

Evidence: Existing Brand/advertising/partner services; shared template/capacity prerequisites in progress.

Checks: No new full Flares acceptance claim.

Status: Not yet implemented beyond existing foundations.

Open: Implement and verify Flares lifecycle after shared placement prerequisites; provider dispatch remains off.

Original task closed:false

14. Enforce independent original retention on every upload path

Owner: Media

Closure criteria:
- Every new Brand, Academy and other upload/import path stores an independently controlled original with exact identity, ownership, byte size, integrity/provenance and a durable receipt before provider delivery.
- Resumes, cancellation, retries, duplicate submissions, corruption and changed/missing/cross-company originals fail safely; provider-only copies never satisfy retention.
- Existing playback preserved; historical gaps visible; actual retained-object restore/re-ingest acceptance separately evidenced.

Current increment: eb2b00f integrated asc00d861: new Brand/Creator/Academy uploads retain R2 originals before Stream ingestion, immutable per-part manifest receipts, signed bounded source reads, scope checks and diagnostics. Review correctionsf3f96a/db7f714 integrated as8d3f26d/b529838: replay pins retained receipt, exact provider metadata/signed policy, and legacy source is rechecked before new encoding.

Evidence: drizzle/0050_media_original_receipts.sql; lib/server/media-originals.ts; lib/client/original-upload-pipeline.ts; tests/media-originals.integration.test.mjs; NEXT15-MEDIA-VERIFICATION-20261008.json.

Checks: 174 affected media tests; full combined1295pass/10skip/0fail. HMAC/range byte restore and lost acknowledgement/abort resume verified with synthetic fixtures.

Status: File-upload increment implemented, tested and integrated; not deployed.

Open: Actual provider acceptance, legacy missing-source recovery, live broadcast originals and second-cloud replication remain open. Regional plan exists but was not executed.

Original task closed:false

15. Implement and test the agreed3–4-provider cloud delivery strategy, includingMux evaluation and priority-market playback tests

Owner: Media + Command

Closure criteria:
- Official current evaluation of3–4 cloud-leading provider options includingMux, cost/encoding/storage/delivery/security/retention and operational tradeoffs.
- Provider-neutral job/receipt/playback adapter with verified original prerequisite, failures/retries and owner-selected provider configuration; no new paid resources/accounts inferred.
- Measured playback/latency/error evidence in North America plus early Asia and other chosen markets, with honest distinction between fixture tests and real regional probes; migration/fallback/recovery verified.

Current increment: Four-provider contracts and finite comparison/acceptance plan for Cloudflare Stream, Mux, Bunny Stream and AWS MediaConvert; pure non-executing Mux adapter.

Evidence: docs/testing/NEXT15-VIDEO-PROVIDERS-20261008.md; lib/domain/video-providers.ts; lib/server/video-provider-adapters.ts; lib/server/mux-ingest-plan.ts.

Checks: Contract fixtures pass; no live geographic/provider results.

Status: Researched and contract scaffold tested/integrated; provider selection/execution open.

Open: Provider selection/terms, paid or live activation if needed, and actual regional probes.

Original task closed:false
