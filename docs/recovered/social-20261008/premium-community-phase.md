# TNGO premium community: platform investigation and implementation sequence

Investigated 1 October 2026 against baseline 7b6caae (live v97). This is an extension of the existing TNGO application, not a replacement platform.

## Product direction

A premium, video-led community connecting real people around firearms, shooting sports, craftsmanship, training and responsible ownership. TNGO sets one platform-wide policy and central enforcement/appeals process. Brands do not define their own moderation policies or receive separate review queues. Account ownership still restricts editing another account's content. Public display names need not reveal legal identity. Verification must describe the actual check; verified email, a payment or a completed profile does not prove personhood.

## What the code already supplies

| Area | Current evidence | Decision |
| --- | --- | --- |
| Application | package.json: React 19, Next-compatible routes through vinext/Vite; worker/index.ts deploys to Cloudflare | Extend current application and preserve deployment identity. |
| Accounts | lib/server/clerk-customer.ts authenticates Clerk subject and checks primary verified email; lib/server/customer-context.ts binds it to each request | Reuse stable accountUserId. Never key social identity by changeable email. No person-verification claim exists here. |
| Data | db/index.ts exposes D1 DB; db/schema.ts has content, channel teams, Academy and policy receipts | Add social tables incrementally. Channel team membership is not premium community membership. |
| Video | lib/server/cloudflare-stream.ts, recorded-video-playback.ts and worker Stream bindings | Keep current playback working. Mux remains a candidate, not an implemented replacement. |
| Media | R2 BUCKET and private import/publishing controls | Preserve originals and rights decisions. Keep member identity evidence out of public media. |
| Money | stripe-academy.ts and worker STRIPE_TEST_* bindings | Existing Academy test checkout is not a live premium membership system. |
| Policies | policy-acceptance.ts plus existing legal/community pages | Reuse revision receipts when final community participation terms are activated. Do not silently accept new terms. |
| Operations | Odoo adapters and enquiry delivery | Keep commercial/customer support integration separate from the social message delivery path. |
| Social | No member follow graph, live chat service, notification inbox or member-personhood workflow found in the reviewed schema and application paths | Build the core social records within TNGO. |

This was a source audit plus Site version check, not an audit of production secrets, identity-provider configuration or vendor account approvals.

## First delivered slice

/account/community and /api/account/community-profile provide a private display name, optional introduction and up to five standard interests. Migration 0040 stores profiles against authenticated account IDs with optimistic version checks. The API has no identity/status/payment/visibility grant fields and no target-account selector. It rejects unknown fields, stale edits, unauthenticated requests, cross-origin writes and oversized bodies. Nothing in this release publishes a member directory or opens conversations. Names are not unique handles and must never be used as authorization identifiers.

Identity documents are not collected. Profile data remains private to its account through this API. The eventual public-profile release must add explicit visibility controls, deletion/export integration and central moderation before publication.

## Proposed architecture

The TNGO application owns profiles, content IDs, follows, blocks, durable discussion records, policy receipts, moderation and membership entitlements. Delivery providers are adapters, not the owners of these records. Keep separate records for account authentication, person verification, premium access and enforcement status. None implies another.

A discussion references an existing TNGO video or event. A write authenticates the actor, checks current eligibility and room state, applies moderation, persists its result with a unique message ID, and sends approved events via a transactional outbox. Reconnect recovery uses durable cursors. Removal events reach clients and archive views. Public-safe member projections never include provider subjects, email, legal identity or verification evidence.

A first feed should be chronological content from followed accounts, with editorial recommendations separated and labelled. Premium value should be measured by useful connections, returning members and constructive participation, not raw posting volume.

## Transport decision

Centrifugo is the preferred open-source prototype: Apache 2.0, channel subscriptions, authenticated connections and reconnect history. It still needs a separately operated service; it is not a drop-in Cloudflare Worker. Durable long-term message storage and TNGO moderation stay in the application. See https://github.com/centrifugal/centrifugo.

Cloudflare Durable Objects is the alternative prototype because TNGO already uses Workers/D1/R2. Official documentation supports stateful chat and WebSockets: https://developers.cloudflare.com/durable-objects/ and https://developers.cloudflare.com/durable-objects/best-practices/websockets/. The inspected Worker has no Durable Object binding/class. Support in the existing Sites deployment must be demonstrated before adopting it. Do not add unsupported hosting-manifest fields. This is managed proprietary infrastructure, not a fully open-source stack.

Choose after the same measured test: 100/1,000/5,000 concurrent viewers, controlled traffic and bursts, reconnects, moderated-message deletion, one service failure and recovery. These are proposed test tiers, not proven capacity. Record p50/p95 latency, loss/duplication, CPU/memory, database writes, recovery time and projected cost. Final launch capacity follows the measured result and expected events.

## Verification and commercial provider decisions

Choose the assurance target first: uniqueness of a human participant, identity-document verification, or an invitation/assisted review programme have different guarantees and exclusion costs. Compare geographic coverage, liveness/spoof resistance, repeat-account detection, accessibility, privacy, redaction, pricing and false-rejection recovery. A badge must state its basis. Account security and reporting remain necessary after a successful check.

Stripe's Identity API illustrates separate document and selfie verification results: https://docs.stripe.com/api/identity/verification_reports. This is capability evidence only, not a vendor selection, deployment or endorsement for TNGO. Store only the provider reference, checked assurance, timestamps, expiry/revocation and outcome required for access; avoid duplicating raw identity documents in TNGO.

Provider compatibility remains unresolved for the actual legal entity, countries and business activities. Prepare one accurate description distinguishing editorial firearm media, instruction, memberships, sponsorships and any proposed physical-goods commerce. Assess video hosting, payments, verification and real-time services against it. Do not assume a successful test integration establishes acceptance. Stripe describes account-specific eligibility review at https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs?locale=en-GB. No approval request was sent, and Stripe remains test-only. The attempted Mux AUP URL did not resolve; no Mux content-policy clearance is claimed.

## Ten bounded implementation tasks

1. **Private member foundation (this checkpoint):** self-service profile, interest taxonomy, stable account mapping, private API, persistence/isolation/concurrency checks.
2. **Person verification:** assisted private request/review records, expiry, revocation and atomic audit implemented in the verification checkpoint. Automated provider/assurance selection and signed provider webhook/replay handling remain open. No self-issued badge or automated personhood claim.
3. **Premium access:** independent membership entitlements with explicit lifecycle; evaluate billing compatibility, keep test mode until explicit launch.
4. **Public member identities:** opt-in visibility, safe public projections, central review, export/deletion and precise badges. Confirm what browsing remains public.
5. **Follow/block graph:** member and channel following, block behaviour, private preference controls and anti-abuse limits; chronological following feed.
6. **Recorded-video discussions:** replies, reporting, moderation/appeals and policy receipts with one TNGO standard. Begin with existing approved videos.
7. **Real-time prototype:** compare Centrifugo and supported Durable Object deployment against the same failure/load/cost tests; choose one transport.
8. **Live events:** shared chat UI, host Q&A, slow mode, closure and moderated archives; account for player delay and replay timing.
9. **Notifications and connections:** in-app inbox, preferences and deduplication; connection requests and messaging require block/report controls before launch.
10. **Premium pilot:** invite a limited cohort, verify people and membership independently, measure moderator workload and technical capacity, exercise recovery, then decide launch scope. Member uploads/groups follow demonstrated operational readiness.

## Acceptance and remaining work

This checkpoint verifies only private profiles locally and the existing application regression suite. Browser fixtures render actual page/CSS/footer with simulated account API responses. SQLite tests execute the profile migration and real SQL with simulated authenticated contexts. They do not establish production Clerk access, person verification, payment acceptance, live-chat scale or zero-bot guarantees. Each next task must preserve one bounded checkpoint with evidence and handoff.
