# Brands functional checkpoint — independent review required
Application candidate **ed0b00ea0d9e3e5073a00c52387a5200d0140906**, parent ddad781c68932d2b05cc6079be6752f91ebfe6b6, branch review/brands-20261016-rebuild.
No self-PASS, live media change, authenticated production assertion or deployment.

## Exact design remains unchanged
Figma JQDhlv08gq6jJj4YgFAU6Q accepted version2411013607647297212; desktop6:19, phone6:214, TV6:307, directory2:2/29/59. No Figma edits.
Prior [comparisons](../brands-corrected-20261016/README.md) and [responsive captures](../brands-corrected-20261016/RESPONSIVE.md) remain reference evidence for the unchanged styling. This code change adds focus behavior and focusable placeholder groups only; affected behavior needs renewed Home review.

## Changed application paths since ddad781
- app/brands/brands-tv-focus.tsx — Brands-only TV arrow navigation, nearest directional focus, Back/Escape returns to hero; excludes editable fields/modal/phone and respects already-handled events.
- app/brands/layout.tsx — mounts that controller.
- app/brands/brand-media.tsx — accessible focus targets for all six placeholder slots; rail scrolling only intercepts events originating on the rail. Enter never fabricates playback.

## Fresh actual application runtime
Vinext/Vite starts in this managed cloud workspace. Initial actual route failed with D1_ERROR:no such table:channels. Initialized only the ephemeral local Miniflare DB from all76 repository migrations, inserting the same org_tngo fixture prerequisite as existing tests. No production connection, credentials, deployment or live writes. This is a runtime fixture, not a claim of current production data.

[Results](runtime.json): all four actual /brands routes rendered the correct identity, three film placeholders and four image slots, no video elements or page errors; media endpoints200.
[Publication inventory](publication.json): all four isolated media responses contain0items. Actual media content binding remains unverified; no fabricated published items added.
Signed-out actual /api/account/community-profile returned401. No signed-in Clerk session tested.
Actual isolated contact POST returned201 and a saved reference; replay returned200 with same reference; invalid recipient400; cross-origin403. Receipt is not delivery.
[TV results](tv-focus.json): for every brand, Right reaches film2then3, Down reaches Stories, Escape returns tohero, Enter opens contact. Actual1920×1080 Vinext browser, simulated keyboard, not physical remote certification.

| Actual route (isolated migrated DB) | Fresh desktop screenshot |
|---|---|
| /brands/pof-usa | [capture](pof-usa.jpg) |
| /brands/hardy-rifles | [capture](hardy-rifles.jpg) |
| /brands/archon-firearms | [capture](archon-firearms.jpg) |
| /brands/grayboe-rifle-stocks | [capture](grayboe-rifle-stocks.jpg) |

Full application screenshots include shared root/account/legal behavior omitted by earlier component harness. Any shared baseline mismatch needs its owner; component screenshots must not be substituted for route proof.

## Fresh checks
- TypeScript noEmit/incremental false PASS.
- [Build](build.log) PASS.
- [Lint](lint.log)0errors/imgwarning.
- [40 focused publication/capability/Odoo enquiry tests](contract-tests.tap) PASS0failures.
- [Actual route/contact script](runtime-check.mjs) and [TV script](tv-check.mjs). Scripts retain base candidate labels from their initial authoring; JSON testedApplicationCandidate records the actual unchanged tested source snapshot.

## Exact outstanding dependencies / minimal resolution
**Follow: implementation gap, not a design approval gap.** Search db/schema.ts, drizzle, app/api and lib found no channel/brand-follow storage or endpoint. Existing identity contract is lib/server/customer-context.ts/getCustomerContext().user.accountUserId (Clerk). Minimal real implementation: account-scoped channel-follow table with unique account+channel, authenticated private no-store GET/PUT or DELETE, same-origin mutation and verified/active channel gate, persisted-state reload, pending/error/retry states. Extend safeAccountReturnTo in lib/auth/customer.ts to recognized Brands paths for sign-in return. No localStorage-only substitute, invented success, counts, Premium rule or paid subscription reuse. Requires isolated auth/account-switch tests and migration review before Command applies anything live. The present Follow control remains explicitly unavailable.

**Contact delivery: existing intake is receipt-only.** app/api/v1/channels/[slug]/contact-enquiries/route.ts inserts brand_enquiries and audit_events, then returns201. It does not enqueue or send an email. Existing internal Odoo endpoint app/api/internal/odoo/enquiries/route.ts requires TNGO_ODOO_CRM_TOKEN and TNGO_ODOO_CRM_ROUTES_JSON and operates on tngo.enquiry.export outbox records. Direct brand intake does not create those records. No existing universal dealer recipient exists. Minimal resolution: use a verified brand-recipient delivery adapter with configured destination/routing and durable delivery acknowledgement, or explicitly staffed studio forwarding with verified receipt; do not treat stored status/receipt as external delivery. Actual bridge configuration/poller availability was not inspected and is unverified, not asserted absent. Never send test enquiries to real recipients.

**Auth/current publication: environment evidence remains required.** Isolated signed-out DB/render and existing contract tests pass; real Clerk sign-in, account switching, current D1 published records, four current galleries and Odoo delivery need an authorized review/test environment with those existing bindings. No VPS is required for the frontend build demonstrated here. No credential searches/workarounds performed.

## Review handoff
Home must independently review this new exact application candidate, particularly TV focus and all existing outstanding fidelity/functional findings. Prior review target ddad781 remains immutable and preserved. Command alone merges/deploys after exact-candidate review and applicable approval.
