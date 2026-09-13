# Published: Academy paywalls and owner controls

The user explicitly requested “PLease publish”. Native Sites deployment succeeded for version 74. This supersedes the earlier publication approval block and the “not published” status in the Academy paywall handoff/control documents.

- Public domain: https://tngotv.com
- Course Studio: https://tngotv.com/course-studio
- Returned production URL: https://tngo-tv.zenas-capetown.chatgpt.site
- Site: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`
- Workspace implementation checkpoint: `72f34dd`
- Native pushed release commit: `c9f3973a06c6122d133c959774a9eac5318fa0c3`
- Matching source tree: `c0e861ba8940fd6cf200417b25b85ddbe334a06f`
- Version: 74
- Saved version: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_33b5c58ce50881918bec43fd737aacb2`
- Deployment: `appgdep_6aa5d148d72c81918e5ffe8b1d1d6eea`
- Native terminal status: `succeeded`; environment revision 14.

Validated source was synchronized without rewriting history; source trees matched, source push succeeded, and the supported Sites packaging helper produced the release archive. It includes migrations 0033 and 0034, the Worker entrypoint and original D1/R2/Site identity. Existing hosted environment and public audience were preserved.

Owners can open Course Studio → Pricing & sales → select a paid class → Turn paywall on / Turn paywall off. Works for published classes. Off permits signed-in free enrollment while retaining the price; on restores payment requirements for non-purchasers. Valid purchases and learning progress are retained. No existing course setting or content was changed as an acceptance test. Payments remain test-only.

Validation: identity, typecheck, lint, build and all 43 test files passed; isolated real-component browser checks passed on desktop/mobile. Native deployment status confirms publication, not a real authenticated production payment or owner toggle session. See `academy-paywall-controls-20260913.md` and its evidence directory for the tested behavior and limits.
