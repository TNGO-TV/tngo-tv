# TNGo production release — verified final record

Prepared 7 October 2026 (America/Los_Angeles). Receipt timestamps use UTC. Final live acceptance saved 8 October 2026 UTC. This records the published release separately from the authorized next development phase.

## Published application and preservation

Live application: https://tngo.tv on the existing owner Cloudflare Worker **tngo-tv**, published through its established Wrangler workflow.

- Source before the RSC correction: **a3a884a8fb91c94667fb2673fb5e687a4b3c6ec0**.
- Worker before the correction: **6fa31c4c-4b1b-4cb5-ab8a-f2d2660199e2**, verified at 100% traffic. This is the immediate pre-correction rollback version.
- Earlier preserved rollback: **84bdeed7-b0bd-4c37-ae43-3c483fb3afd3**, after the approved Clerk domain/key adjustment and before the application release.
- D1 **tngo-tv**, ID **1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5**; R2 **tngo-tv** / **BUCKET**; **ASSETS**, **IMAGES**, compatibility date, routes and all **19 secret binding names** were preserved.
- Source reconciliation retained the existing creator/viewer routes, Academy contracts, Odoo addon source, Studio navigation and age gate, while removing demo analytics.

## Database and recovery evidence

Native Wrangler 4.92.0 applied exactly **0044–0049**: newsletter preferences, channel artwork revisions, creator submissions, Academy lesson notes, lesson resume and Odoo links. Each migration and its ledger insert used the native transactional operation. Ledger **44 → 50**; live quick check **ok**, **zero foreign-key violations**. The RSC correction requires no migration rerun.

Private VPS recovery directory:
**/home/ammosync/.tngo-odoo/backups/production-release-20261008T021137Z**

- **production-d1.sql**: 1,535,523 bytes; SHA256 **1c26575ce52c43f1abf29fdd4403564252e42c469e10eaee02cc38d987fda786**. Isolated restore/rehearsal passed integrity/FK checks, preserved 96 application tables / 1,883 application rows, and verified schema equivalence before and after migration.
- **preserved-release-source.bundle**: verified bundle for a3a884a8; SHA256 **e66256a7ce465f4ae0dd64c72fb53e8c1664ca9dce0a6a14fd8154a9f5c39a13**.
- **preserved-release-source.tar.gz**: SHA256 **01950765fbc9ea6affe24859557eeb86fc6593958cfbd1c2ceef67b60da4fc8a**.
- **runtime/receipt.json**: stable prior Worker capture with 64 modules, configuration metadata, routes/domains and rollback identity.
- R2 inventory: **0 objects / 0 bytes** at capture, as verified by the coordinator. Inventory-only evidence; there was no payload to archive then.
- Earlier milestone backups were preserved separately; this release does not overwrite them.
- Key evidence files in the private directory: **d1-migration-compatibility-receipt.json**, **verified-live-migration-receipt.json**, **preserved-source-receipt.json**, **postdeploy/receipt-verified.json**.

Limits: Worker settings contain secret names, not decrypted values. The module endpoint does not return static asset bytes; rollback retains their provider reference. D1 is a pre-migration snapshot, not a later full-data snapshot. No new full Odoo, Clerk, Stripe or other provider database export is claimed. Do not overlay the SQL dump onto populated production.

## Public routes, favicon and authentication

The existing postdeploy receipt records **15 passing HTTP checks** and matching provider version/resources. Anonymous protected Studio requests retain the required sign-in redirects and return paths.

| Host | Verified destination |
| --- | --- |
| https://studio.tngo.tv | https://tngo.tv/studio |
| https://creators.tngo.tv | https://tngo.tv/channel-studio |
| https://brands.tngo.tv | https://tngo.tv/brand-studio |

Each host uses a 302 canonical route redirect and rejects POST with 405. Destination role checks remain. These public checks alone do not prove signed-in acceptance.

The coordinator verified the live HTML favicon link **https://tngo.tv/favicon.svg?v=20261007** and matching bytes SHA256 **eae8a2a8e55f95eb79a909ead659cdca2ed080c4922b0986bc461872c509dbf4**. The SVG clips the existing approved logo to its TN symbol; the original PNG is unchanged.

Clerk remains the same application/production instance, with approved primary domain **tngo.tv**. Five required DNS records were verified and the sign-in form rendered. The existing hosted portal remains **accounts.tngo.tv**; no unsupported portal-only rename was performed.

## RSC correction — final fields

Signed-in Academy → Course Studio navigation exposed a concrete defect: **/course-studio.rsc** bypassed the Clerk page matcher although direct HTML worked. The correction recognizes a terminal .rsc suffix on the same customer roots, preserving origin and role boundaries.

Three new regression tests failed before the fix. The corrected auth suite passed **23/23**, covering all ten customer roots, nested pages, exact owner-subject checks, actual anonymous/invalid-session page redirects, legacy identity rejection and origin exclusions. The coordinator's subsequent cloud-verify finished exit **0**: **1,223 tests, 1,213 passed, 10 skipped**.

- Final correction commit: **fa140b5510c15d6df1a17694a0db51067ffc7697**.
- Final Worker: **6d07af63-0334-402f-9999-4b89a9540d44**, deployed **2026-10-08 02:52:28 UTC** (7 October 19:52:28 PDT); the coordinator confirmed 100% traffic and all 19 secret bindings retained.
- Final source/deployment backup receipt and hashes: **rsc-fix-source-receipt.json**, **rsc-fix-deploy.log**, **rsc-fix-final-acceptance.json**. Source bundle SHA256 **03e7a82fcffbb3d9313fbb8529551a9e418337d1c9b167259dd987f0f7d13098**; archive SHA256 **00adf4c45237d8b201ef7fce1341fae7a817a2b863ad399da3a2785f196db194**; final acceptance SHA256 **ee5532d7067726b034e030da6ee1eb55eed4a9ce75527b9e1e0b9646b6b00bcf**
- Fresh signed-in Academy → Course Studio link journey: **PASS**, observed by the coordinator after a fresh reload. The complete owner Course Studio overview rendered with one private draft. RSC requests returned 200 with **private, no-store**.
- Signed-in studio/creators/brands journeys and anonymous gates: **PASS**: authenticated Studio, Creator and Brand host entry journeys rendered their existing private destinations before the RSC correction; all host mappings and resource bindings were reverified afterward. Final anonymous Course Studio HTML returns 307 to sign-in, and Course Studio/Studio RSC payloads contain sign-in redirects with private, no-store caching
- Initial post-deployment browser readback at 02:53 UTC still exhibited the old redirect behavior and lacked the Clerk boundary's private cache directive. A subsequent fresh readback after propagation showed the corrected response and complete page; no second code change was required. Google sign-in and the existing owner identity journey passed earlier in this release. No new account, payment, upload or publication was created by acceptance.

## Incomplete separation and pending choices

The isolated private test Site remains at **https://tngo-tv-testing.zenas-capetown.chatgpt.site**, with separate D1/R2 and disabled production integration flags. Published favicon build: native Site version 2.

The **tngotv.com** transfer from the legacy Site to the isolated test Site remains unresolved after provider internal error **MCP -32603**. The original legacy attachment was retained. Do not claim successful separation or delete/recreate records to conceal the failed transfer.

Pending choices: application-hosted Clerk components on **auth.tngo.tv** instead of unsupported hosted-portal-only rename; future billing use of **accounts.tngo.tv**; destinations for **ads**, **cloud**, **operations**; and whether **manage.tngo.tv** means an owner-only centre. Existing working auth stays in place meanwhile. No new role grants, live payment activation, content upload or social dispatch is claimed.

Planning geography is **North America plus early Asia plus other chosen markets**. No sequential US → Europe → Asia restriction applies. This record does not start the next fifteen tasks or a timer.

## Testing-domain provider escalation

Operations: remove_custom_domain for domain ID appgdom_6a9219373d148191a16602d29a0f4a49 on legacy Site appgprj_6a8c3d1418188191a3467d4d3b44d2b5, then bounded refresh_custom_domain_status. Exact connector result: MCP -32603: Internal error. No request ID was supplied. Relisting retained the original attachment. Provider support must inspect/repair that association before transfer is retried. The initial automatic approval misidentification was addressed by verifying the exact tngotv.com ID; subsequent bounded calls failed inside the provider. Further blind retries were stopped.

## Current routing record

Cloudflare route pattern tngo.tv/* still targets tngo-tv; deployment recreated the ordinary route under ID 625428fd625e44338211aed72c28c5d7. All four expected custom hosts remain. Actual D1/R2/ASSETS/IMAGES binding definitions and 19 secret names match the earlier release readback.
