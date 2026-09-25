# Learning release — 25 September 2026

Owner deployment authorization relayed by task01a0d5d8-1054-7e53-aa75-11d9b2421801: “Let us deploy, I want to see the learning product.” Central fast-forwarded cleanly from62671374f05bc57900dcdb216d401c9c3dcd46af to the exact candidate013c1eef27e48c3768c71afb4261955ad1e81419. Other owner checkouts were not modified.

**Production v90 succeeded** through the native Sites hosting workflow.

- Project: appgprj_6a8c3d1418188191a3467d4d3b44d2b5.
- Saved version: appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_5080f065b1388191abaecbbc40398b09.
- Source:013c1eef27e48c3768c71afb4261955ad1e81419.
- Deployment: appgdep_6ab649bbb6308191961a79ee3c0872ee.
- Native status:succeeded, failure_message:null, env_set_revision:18.
- Native completion:2026-09-25T10:15:59.558103Z.
- Native deployment URL:https://tngo-tv.zenas-capetown.chatgpt.site; custom domain:https://tngo.tv.
- Prior rollback version:v89. Database migrations are additive and are not undone by an application rollback.

Central independently ran node scripts/cloud-verify.mjs on Node22.22.1: Site identity, TypeScript, lint, production build and542/542 tests passed. Evidence: evidence/learning-release-20260925/cloud-verify.log. Existing candidate integration/browser evidence is retained in its handoffs; no additional browser or real-account acceptance is claimed.

Migration0036_tngo_enquiry_routing.sql and the matching journal were confirmed inside the saved deployment archive. Sites documents migration application/recording before Worker upload; native deployment succeeded without migration errors, so that standard migration phase completed. No separate manual migration or backfill was run. Independent table/ledger inspection was not available: the native database overview returned only the first50 alphabetic tables; the local Cloudflare account did not expose this managed Site database. Do not represent this as an independent SQL-ledger verification.

Learning URLs:
- https://tngo.tv/academy
- https://tngo.tv/course-studio?template=academy-programme
- https://tngo.tv/studio/templates
- https://tngo.tv/studio/odoo

Studio URLs retain existing authorized-account protections. Programme/workshop/resource-guide creation produces private draft structures; no lessons, courses, entitlements or media were fabricated/published. Current branding/logo, audience, Site identity, DB/BUCKET and existing test-only payment/provider boundaries remain. Bridge tokens were not provisioned; CRM intake/machine bridge remain disabled by default. No Odoo credential was read or copied.
