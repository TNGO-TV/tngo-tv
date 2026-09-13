# CP6-A — live account prechecks and participation record

13 September 2026. **Account gates remain open; overall NO-GO unchanged.** Started clean at `a51fb3e5f149bebdc38f1ebaa36ebb4d2fa212f3`. This bounded task adds evidence and a concrete account-holder acceptance record. No accounts, grants, settings or application source changed.

## Fresh results

Read-only Sites check: original active TNGO Site, version 74, `https://tngotv.com`. Host Clerk CLI 3.3.0 doctor passes authentication, project linkage, reachable application and existing instance IDs. Only shell completion warns. Read-only deployment status confirms production DNS, SSL, mail and configured Google complete. Provider configuration does not prove real mail delivery, Google tester eligibility or completed login.

Fresh anonymous headless Chromium used the existing TNGO browser installation with a new context; no saved session, test token, identifier, password or OTP was supplied. Both signup and sign-in returned 200 and rendered email/password/Google controls. `/studio`, `/course-studio` and `/channel-studio` redirect to `/sign-in` with their exact `return_to`. Four account/Studio session APIs return 401 and `Cache-Control: private, no-store`. Nine observations passed their applicable precheck assertions. No physical-device or signed-in journey was tested.

No recovery control appears on the initial sign-in form. Static inspection shows the page delegates to Clerk's SignIn component with hash routing. Account-specific continuation and actual reset mail remain unattempted; neither a broken recovery flow nor a working recovery flow is established. No speculative reset URL or bypass was added. Source routes normal sign-out through Clerk, but that is not a real sign-out acceptance result.

Evidence: [provider and scope record](evidence/CP6-A-accounts.json), [browser observations](evidence/CP6-A-browser.json). CP1's older account settings/owner profile remain historical; those fields were not freshly re-read here. Existing CP5 regression remains 46 passing test files; per checkpoint rule 4, it was not redundantly rerun for documentation-only work.

## Required account-holder record

The testing lead, issue recipient, roster and start time were requested during this task. No answer or new human acceptance evidence was received before this handoff. Names below remain unassigned rather than fabricated. Do not share passwords, OTPs, reset links or browser session data.

| Gate / participant | Action and expected result | Result |
| --- | --- | --- |
| CP6-02 / owner | Name testing lead and private issue recipient; confirm start date/time in SAST and participants for each required role | Pending; 14 September 08:00 SAST is only an assumption |
| CP1-01 / existing owner | Fresh browser: open `/sign-in?return_to=%2Facademy%2Flibrary`, sign in normally and complete inbox challenges; reach library and correct owner workspaces | Pending account-holder participation |
| CP1-01 / external learner | Register own email, receive and complete actual verification, sign in; library accessible, Studio privilege absent | Pending named tester and participation |
| CP1-01 / both | Sign out, Back/reload and revisit private pages; private access denied; normal sign-in works again | Pending |
| CP1-02 / account holder | Enter own email and follow provider continuation to recovery; receive reset mail, reset own password, log in with new password; record old-session behavior | Pending; capture safe step/screen if recovery cannot be reached |
| CP1-04 / instructor | Use approved existing scoped invitation/grant; correct Course Studio available, owner-only actions and other workspace access denied | Pending named identity and hosted acceptance |
| CP1-04 / brand editor and viewer | Accept intended invitation; correct channel only; editor can perform intended draft action, viewer cannot write; approved revocation removes access | Pending roster and scoped acceptance; no grants/revocations performed here |
| CP1-03 / approved Google tester | Complete restricted tester consent and callback; confirm intended role/destination | Pending; configured Google is insufficient, audience unchanged |

For each step record time/timezone, version, role, browser/device, expected and actual result, pass/fail/blocked and issue ID. Use the private reporting template in `CP6-TESTER-PACK.md`. API-created accounts, impersonation tickets, test OTPs and mocked sessions cannot replace the normal account-holder evidence above.

## Remaining work and next independent checkpoint

CP1-01/02/04 and CP6-02 are still dependency-blocked; CP1-03 is unverified if Google is offered. No limitation waiver or scope reduction is inferred. All other CP6 gates remain open unchanged. The next independent task is CP6-B production recovery/storage/alerts. Account acceptance can be completed when the requested participants/results arrive; do not repeatedly rerun the anonymous prechecks as a substitute.
