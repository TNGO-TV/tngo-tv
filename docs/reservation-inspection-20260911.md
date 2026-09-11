# Private course upload connection inspection — 11 September 2026

Owner asked to continue after the mobile milestone. Existing work preserved; no repeated application/Clerk setup.

Production read-only evidence: Sites hosted environment revision 14 still contains Stream token, customer code and webhook configuration (secret presence is not permission verification). Live DB academy_media_uploads contains the original reservation academy_upload_821c01a9-7df3-47d4-a989-b0e7ba7820eb, asset_ad47aaef-2dab-4ab4-a58e-6b987f30e512, provisioning, null provider ID, expired 2026-09-09T23:57:46.412Z. No new reservation or transfer was attempted.

Added Course Studio owner action **Check upload connection** for unresolved reservations. The authenticated same-origin course route and platform-owner check precede provider inspection; existing per-account and per-upload rate limits apply. It uses the existing hosted Stream lookup for the exact asset. It returns checked time, exact media version and safe provider reference/error code. No provider body, upload address or token is exposed. It never creates an upload, changes privacy, binds a provider record, approves, attaches or publishes. No-match is explicitly inconclusive and does not authorize a duplicate upload. The result remains visible in the Studio session; it is not a persistent screening or owner decision.

229 tests, typecheck, lint (existing warnings), build passed. Regression cases cover matching private record, missing record, privacy mismatch, safe error redaction, unchanged reservation and non-owner denial before any provider lookup. These provider responses are fixtures, not live provider verification. Long references wrap on phones.

Exact remaining dependencies:
1. Clerk management authentication expired. Host CLI 3.3.0 doctor verified existing project IDs, but application/instance calls returned Session expired. Production website auth configuration was not changed. A currently signed-in owner can use the new Studio button; automatic fresh-owner-session acceptance needs management reauthentication.
2. No direct Cloudflare management connection is available in this task. The new owner action can inspect through hosted credentials without exporting them. Its real result is still needed. Any found orphan must be reconciled against the exact original reservation before transfer recovery. Do not use a new idempotency key to bypass the hold.
3. Trailer file location remains unanswered. Four course plans and three Firearms topics remain honest in-preparation announcements. No instructional files, videos, reviews or enrolments fabricated.
4. Automated content classification remains unconnected; technical inspection is not content review. Human approval and test-only billing preserved.

No follow-on media provisioning is safe to infer from fixture success or secret presence. Next focused action: owner runs Check upload connection on the saved private technical draft and provides its result, plus the trailer folder location; alternatively restore management authentication for automated owner-session testing.

## Release receipt

Public Version 62 successfully deployed at 2026-09-10T23:26:46.803138Z (11 September local), environment 14. Deployment appgdep_6aa33c9e1fd881918cb6691a27f58e12; version appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_6d7350aafb888191a1a2be1fce3e20c9; Sites source 1d5b427d93e33e84ffdd4cb6a740d88945778fb3; development code 4ca690e.

Hosted archive sha256:a30af1a7014b61e5b9c5f561698a9f0c81e0a9c6b4bfafc26e8eea759c8b0bea. Public URL https://tngotv.com; returned Sites URL https://tngo-tv.zenas-capetown.chatgpt.site. Anonymous /course-studio returned 307; POST action inspect against the exact saved reservation returned 401. Authenticated live provider lookup was not performed because management authentication is expired. No owner UI browser acceptance claimed for this feature.
