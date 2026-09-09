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

The resumed provider CLI confirmed these exact values on 9 September:

- Authorized JavaScript origins: `https://tngotv.com` and `https://www.tngotv.com`.
- Authorized redirect URI: `https://clerk.tngotv.com/v1/oauth_callback`.

Use a TNGO-owned Google Cloud project and its web OAuth client. Verify that project's ownership and the consent-screen production configuration before entering its credentials into the existing Clerk production connection. Neither project ownership nor consent-screen readiness has been verified here because Google management access is missing.

[Production dashboard](https://dashboard.clerk.com/apps/app_3J5FDk6kQfWbfofchl1ZticbuWz/instances/ins_3J5qUMgwc0DpFAylSOPf0YXvYw4)

The CLI paused at Google credentials. Resume `clerk --mode human deploy` from this repository once credentials are available. Authenticated `clerk deploy status` reports `domain_pending`: DNS, SSL, mail and Google pending.

## Release status

Public Version 55 and hosted environment revision 12 remain unchanged. Validated Version 56 is saved, not deployed. Instance creation does not activate website authentication.

After domain and Google verification, transfer matching live keys directly into hosted settings and bind an explicitly approved verified production owner subject with an active owner membership. Then release through Sites, preserving human publication controls and test-only billing.

Prior real development signup, account-entry, role-separation and sign-out checks passed; the full verifier passed 226 tests. Production Google login and real private Stream upload/processing/review/playback remain unverified. Stream technical checks are distinct from the still-unconnected automated content classifier.

## Consolidated remaining access and owner actions

1. **Cloudflare DNS:** authenticated management access with zone read and DNS edit for `tngotv.com`. Verify account and zone ID against the domain and its authoritative nameservers before adding the five records above. No account/zone ownership verification is claimed: Wrangler reports unauthenticated. A Stream API token does not establish DNS edit authority.
2. **Google OAuth:** access to the TNGO-owned Google Cloud project/consent screen and web OAuth client, plus its credentials supplied directly to Clerk. No Google Cloud connector or installed `gcloud` is available. The provider-generated callback above is verified; the Google project is not.
3. **Production owner:** explicit designation of a verified production Clerk subject. Bind only that subject, with an active owner membership. Do not use a development user, first signup or email matching as a substitute. Personal signup can remain deferred.
4. **Private-media acceptance:** either an authorized TNGO Stream test-runtime connection, or authenticated hosted access after release. Hosted Stream secrets are write-only; no usable local provider connection is available. Preserve quarantine and human review, and test upload → processing → review → attachment → entitled playback plus anonymous/unentitled denial without publishing fixture courses.
5. **Legal delivery:** the separate Legal project's destination/access is not exposed in the available project/task list, and no send-message tool is available. The ready-to-use brief is `docs/legal-document-list.md`.

Sites environment-management access is available. Hosted keys and activation remain deferred until dependencies 1–3 are ready; no additional setup approval is requested. Automated content classification is a separate missing provider connection, not a prerequisite to the existing human moderation workflow.
