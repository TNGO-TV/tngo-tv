# Academy review of native auth proposal — 21 September 2026

Read-only inputs: app owner's `docs/app-readiness/CONTRACT.md`, `contracts/README.md`, and `contracts/tngo-platform.openapi.yaml` in the assigned app workspace. No native, shared auth, provider or Worker change in this checkpoint.

The proposed **separate `/api/mobile/v1/*` verified Clerk bearer boundary** is compatible with Academy ownership in principle, subject to Central approval and real token evidence. Do not expose it by relaxing the web handler's `requireSameOrigin` or treating absence of browser headers as native authorization.

Concrete integration requirements:

1. Native adapter verifies signature/JWKS, configured issuer, actual intended audience/authorized party, expiry, active/nonpending session and verified/unlocked/unbanned user. Derive stable namespaced actor on server. Missing or mismatched claims fail closed; no invented audience or permissive absent-azp exception. Capture sanitized claim names/configuration evidence in an authorized development session, never tokens.
2. Existing OpenAPI 0.2 `/v1/*` is the **paired-device/viewer** contract. Its opaque hashed device bearer is not a native Clerk session token. Do not forward one into the other validator or reinterpret a TV token as an account. Existing owner-only TV approval stays unchanged.
3. Reuse server Academy entitlement/course/lesson/version and transaction helpers behind explicit adapters, not by copying actor-supplied IDs into headers. Preserve nondisclosing 404 for inaccessible course/lesson and the existing optimistic progress/event replay rules. Percentage/completion is not timecode seeking.
4. Native policy receipts must use the same approved exact-version registry and verified actor transaction as browser receipts through a separately verified transport. App sends explicit choices only; it never manufactures actor, timestamp, accepted=true historical state or accepts on behalf of a creator entity. Web endpoint remains same-origin protected. No API is registered by this proposal.
5. Private DTOs/responses/errors are no-store; no service-worker/offline persistence of acceptance payloads or private media. Logout/account switch clears per-account in-memory UI, pending requests and playback; a late receipt or course result cannot populate another account. Test failed sign-out visibly and confirm server session termination separately.
6. Previously issued media tokens can last up to two hours; revocation denies new grants, not instant erasure. Stripe remains test-only. Native schema must distinguish expiry from entitlement and must not add purchase/billing policy implicitly.

Remaining mobile contract gaps: actual authorized issuer/audience evidence, active-session revocation behavior, response adapter mapping, supported error DTOs, secure provider configuration, physical internal builds and actual account switch/media tests. The app's unmounted fixtures and this review close none of those provider/device gates. Central should approve a versioned mobile specification before shared auth changes; the existing legacy OpenAPI must not be advertised as that specification.
