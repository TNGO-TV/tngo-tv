# Production Clerk connection — 9 September 2026

This update supersedes the earlier not-started status and approval blocker. The user explicitly approved TNGO production setup. The approved interactive Clerk CLI created production instance `ins_3J5qUMgwc0DpFAylSOPf0YXvYw4` in existing app `app_3J5FDk6kQfWbfofchl1ZticbuWz` for `tngotv.com`. Do not request this setup approval again.

## Required DNS connection

Nameservers are `lamar.ns.cloudflare.com` and `hadlee.ns.cloudflare.com`. No authorized DNS management connection is available in this task. Add these provider-generated CNAME records to the existing Cloudflare zone, all **DNS only**:

| Name | Target |
| --- | --- |
| clerk | frontend-api.clerk.services |
| accounts | accounts.clerk.services |
| clkmail | mail.4h255gohlrt9.clerk.services |
| clk._domainkey | dkim1.4h255gohlrt9.clerk.services |
| clk2._domainkey | dkim2.4h255gohlrt9.clerk.services |

Public lookup returned ENOTFOUND for all five names. Preserve the apex website and unrelated records.

## Required Google connection

Configure TNGO-owned Google OAuth credentials in the production Google social connection using the exact redirect URI shown by Clerk. Enter secrets directly in provider settings, never chat or source. Do not reuse Google Drive import credentials or another application's credentials.

[Production dashboard](https://dashboard.clerk.com/apps/app_3J5FDk6kQfWbfofchl1ZticbuWz/instances/ins_3J5qUMgwc0DpFAylSOPf0YXvYw4)

The CLI paused at Google credentials. Resume `clerk --mode human deploy` from this repository once credentials are available. Authenticated `clerk deploy status` reports `domain_pending`: DNS, SSL, mail and Google pending.

## Release status

Public Version 55 and hosted environment revision 12 remain unchanged. Validated Version 56 is saved, not deployed. Instance creation does not activate website authentication.

After domain and Google verification, transfer matching live keys directly into hosted settings and bind an explicitly approved verified production owner subject with an active owner membership. Then release through Sites, preserving human publication controls and test-only billing.

Prior real development signup, account-entry, role-separation and sign-out checks passed; the full verifier passed 226 tests. Production Google login and real private Stream upload/processing/review/playback remain unverified. Stream technical checks are distinct from the still-unconnected automated content classifier.
