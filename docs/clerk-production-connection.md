# Production Clerk connection — 9 September 2026

This update supersedes the earlier not-started status and approval blocker. The user explicitly approved TNGO production setup. The approved interactive Clerk CLI created production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4` in existing app `app_3J5FDk6kQfWbfofchl1ZticbuWz` for `tngotv.com`. Do not request this setup approval again.

## Required DNS connection

Nameservers are `lamar.ns.cloudflare.com` and `hadlee.ns.cloudflare.com`. The owner added these provider-generated CNAME records, all **DNS only**; Clerk now verifies DNS and mail. Do not repeat these changes:

| Name | Target |
| --- | --- |
| clerk | frontend-api.clerk.services |
| accounts | accounts.clerk.services |
| clkmail | mail.4h255gohlrt9.clerk.services |
| clk._domainkey | dkim1.4h255gohlrt9.clerk.services |
| clk2._domainkey | dkim2.4h255gohlrt9.clerk.services |

Earlier DNS lookup failures are resolved according to Clerk verification. Preserve the apex website and unrelated records.

## Required Google connection

The owner configured TNGO-owned Google OAuth credentials and Clerk confirms Google configured. Enter secrets directly in provider settings, never chat or source. Do not reuse Google Drive import credentials or another application's credentials.

The resumed provider CLI confirmed these exact values on 9 September:

- Authorized JavaScript origins: `https://tngotv.com` and `https://www.tngotv.com`.
- Authorized redirect URI: `https://clerk.tngotv.com/v1/oauth_callback`.

Owner selected the existing Zenas Google account to manage TNGO’s web OAuth client. Google access intentionally remains restricted to the owner’s test users. Do not switch the consent screen to public production as a routine setup step. Google project management was performed by the owner, not independently audited here.

[Production dashboard](https://dashboard.clerk.com/apps/app_3J5FDk6kQfWbfofchl1ZticbuWz/instances/ins_3J5qUMgwc0DpFAylSOPf0YXvYw4)

Latest authenticated `clerk deploy status` reports `complete: true`: DNS, SSL, mail and Google are complete for the same existing production instance. This is Clerk readiness, not website release or production login acceptance.

## Release status

Public Version 55 still runs environment revision 12. Matching live keys are staged in hosted environment revision 13 without activation or owner binding. Validated Version 56 is saved, not deployed. Instance creation does not activate website authentication.

After domain and Google verification, transfer matching live keys directly into hosted settings and bind an explicitly approved verified production owner subject with an active owner membership. Then release through Sites, preserving human publication controls and test-only billing.

Prior real development signup, account-entry, role-separation and sign-out checks passed; the full verifier passed 226 tests. Production Google login and real private Stream upload/processing/review/playback remain unverified. Stream technical checks are distinct from the still-unconnected automated content classifier.

## Current remaining dependencies

1. Production owner: the real provider directory currently has zero website users. Obtain explicit owner email designation, then verify the created production subject and bind its active owner membership. Do not infer privileges from Google or Clerk dashboard administration.
2. Activate hosted authentication only with the intended owner binding and release checks. Matching live keys are staged in Sites environment revision 13; activation and owner binding are absent. Published Version 55 still uses revision 12; Version 56 remains saved.
3. Real private-media acceptance needs authenticated hosted access after release or an authorized TNGO Stream test connection. Hosted Stream secrets remain write-only. Automated content classification remains unconnected.

Legal destination is now known: `/srv/ammosync/workspaces/legal`. Read its CURRENT-HANDOFF.md and supply product corrections as a separate handoff; do not publish its drafts.
