# TNGO invited tester pack — held for readiness sign-off

Use `https://tngotv.com` only after the testing lead confirms the allowed scope and exact deployed version. CP6 currently records **NO-GO** for full internal/external testing. Live remains version 74; the local fixes are not yet live. Planned date: 14 September 2026; 08:00 SAST is unconfirmed. Testing lead, issue recipient, roster and session time: **not yet designated**. Do not distribute this pack as a ready-to-start invitation.

## Access and boundaries

Use your own approved account and inbox at `/sign-in` or `/sign-up`. Keep passwords, codes, reset links, cookies and payment/session tokens out of reports. Google requires owner-approved tester eligibility. A learner account does not grant Studio privileges; request intended workspace access from the testing lead rather than using another person's account.

Use only approved authentic material for hosted work. Imports remain private; owner review and explicit publication approval are required. Keep Stripe test-only; stop if a real payment is requested. No fixture courses on the public Site, broadcast/syndication, unapproved external messages or new provider allocation. Do not import `01. Strategy` or either Grayboe `Letter of Demand Edco Services (Pty) Ltd .pdf`. Drive is import material, not video hosting.

## Scripts after the corresponding gates close

Record pass/fail/blocked for each numbered step; an unavailable prerequisite is blocked, not passed.

| Role | Steps and expected results | Prerequisite gates |
| --- | --- | --- |
| Anonymous | 1. Complete age gate. 2. Navigate Home, Watch, Brands, Creators, Shooting Sports and Academy. 3. Search/filter and reset a no-match query. 4. Open approved public film/trailer and test playback. 5. Open private workspace/library entry: no private content or privileged access | CP2 release; real playback acceptance |
| External learner | 1. Register and verify actual inbox. 2. Sign in through `/sign-in?return_to=%2Facademy%2Flibrary`; reach intended destination. 3. Confirm no Studio privilege. 4. Sign out, Back/reload; private data denied. 5. Recover your own password and sign in again. 6. Eligible Google tester completes consent/callback if included | CP1-01–04 |
| Learner without purchase | 1. View approved paid course: lesson body/video locked. 2. Cancel test checkout: still locked. 3. Observe pending/failure then retry: return page alone must not unlock. 4. Enroll in approved free course: only intended entitlement granted | CP3-01/02, CP1 |
| Test purchaser | 1. Complete approved Stripe test checkout for exact price. 2. Confirm webhook-driven library/access. 3. Play protected video and article; seek/retry. 4. Save progress, reload, complete. 5. Operator coordinates test refund/dispute: new protected access denied. 6. Repurchase restores valid entitlement/progress; another learner stays denied | CP3-01–03 |
| Instructor | 1. Enter assigned `/course-studio`. 2. Create/edit approved class, price/resources/modules/lessons. 3. Upload privately; check processing/failure/resume. 4. Submit, receive changes, revise/resubmit. 5. Instructor cannot owner-approve or publish; approved owner releases only with authorization | CP1-04, CP3-01/05, CP5-02 |
| Brand editor/viewer | 1. Accept intended invitation and enter `/channel-studio`. 2. Editor saves approved draft/artwork/rights and reloads. 3. Stale write reports conflict. 4. Viewer cannot write; neither can access another brand. 5. Revoked invitation/grant no longer works | CP1-04, CP4-01/04 |
| Owner | 1. Inspect private review material. 2. Request changes/approve with correct audit. 3. Preview homepage/partner changes and release only when authorized. 4. Save/reload enquiry status and verify controlled error/retry where safely reproducible. 5. Inspect permissions/recovery state; status “forwarded” does not prove a message was delivered | CP3-05, CP4-01/04, CP5 |
| TV / broadcast | Do not advertise general learner activation or live broadcast as ready. After explicit scope agreement and acceptance, use CP4 procedures for actual device approval/expiry/playback or authorized ingest/delivery/stop/recovery | CP4-02/03 |

Use desktop Chrome/Edge and mobile Safari/Chrome when available. Record actual browser/OS/device and whether physical or emulated. Check keyboard focus, form errors, loading states and 200% text. Record missing devices as untested. For performance, record connection region, page/video startup, seeking/rebuffer and upload processing; no live stress tests.

Known limits awaiting acceptance: progress percentage persists but exact cross-session timecode resume is not guaranteed; previously issued playback tokens may remain usable for up to two hours; TV approval is owner-only; automated classification is not connected, so human review remains mandatory. None is silently accepted by using this guide.

## Defect report and stop rules

Send reports only to the testing lead's confirmed private issue destination. Do not paste secrets or personal data. Template:

```text
Date/time/timezone:
Deployed version (confirmed by lead):
Role (no credentials):
Browser/OS/device; physical or emulated:
Route (omit token/query secrets):
Script step / gate ID:
Steps to reproduce:
Expected:
Actual:
Pass / fail / blocked:
Impact and safe screenshot reference:
Issue owner / next action:
Retest version and result:
```

Stop affected testing immediately for private content disclosure, wrong-account access, real charge, destructive loss or broad outage (P0). A primary journey that cannot complete or loses legitimate access/progress is P1 and blocks that journey. Record minor usability defects as P2 with a workaround. The lead coordinates incident response using CP5's recovery procedure; do not reset accounts, restore production or publish material to work around a failure.
