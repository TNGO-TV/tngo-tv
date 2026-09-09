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

## Current release and account status

Version 59 is public using hosted environment revision 14. Matching live keys, activation and explicit owner binding are installed. The owner completed registration and primary-email verification: user_3J6HradogCkN3olu3AaC47R4fTt, zenas.capetown@gmail.com. Existing active owner membership was verified before binding.

Real production session acceptance passed: Platform owner, Studio inventory and Academy Studio APIs 200; sign-out and anonymous account access 401. These checks used an authorized short-lived Clerk ticket, not the owner's password or an end-user Google consent walkthrough. Google intentionally remains test-user-only.

Read docs/TNGO-NEXT-STEP-20260909.md for the exact current deployment and private Stream reservation hold. No further production creation, DNS setup or owner designation is pending. Automated content classification remains unconnected. Human publication and test-only billing are unchanged.
