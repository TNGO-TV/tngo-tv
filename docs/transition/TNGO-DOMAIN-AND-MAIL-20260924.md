# TNGo domain and mail transition — 24 September 2026

Owner decision: display **TNGo**, with TNG representing The Tactical Nation and Go representing the app/site. The intended primary domain is **tngo.tv**. Keep tngotv.com for continuity and eventual redirects. Zoho will handle business mail; the owner is adding the account. This document records staged work, not a completed cutover.

## Verified state

- Existing Site `appgprj_6a8c3d1418188191a3467d4d3b44d2b5`; public release v86; Sites now reports https://tngo.tv as the live URL.
- tngo.tv is attached and now active, with active SSL. Refreshing the existing custom-domain status completed its activation; no DNS write was performed by this task. Public DNS matches both returned A targets and the Site verification TXT. Do not add a duplicate domain.
- Cloudflare zone `48fc6e57f45d7638ee916f687a065b93` is active. Current Wrangler OAuth can read the zone but DNS API requests return HTTP403/code10000. Its available scopes contain zone read, not DNS edit. No DNS-capable token or connector was available in this task. This is a provider permission limitation, not missing owner authorization.
- Cloudflare Email Routing reports disabled/unconfigured. Keep it disabled when using Zoho MX.
- Clerk production currently serves clerk.tngotv.com and accounts.tngotv.com. Changing it before the new DNS is ready would interrupt sign-in.
- Local UI, metadata titles, install name and offline text use TNGo; header TV badge removed. Canonical/provider origins and mailto links remain on the existing domain until replacement endpoints work. Existing artwork and immutable policy revisions are preserved.

## Website DNS: verified existing records

Refresh the Site's custom-domain status before applying these records, in case verification values have rotated. First read and retain the existing zone records; never replace unrelated MX, TXT or delegated subdomains.

| Type | Name | Value |
| --- | --- | --- |
| A | @ | 162.159.143.30 |
| A | @ | 172.66.3.26 |
| TXT | _openai-site-verification | openai-site-verification=_WEbEaIIW8EBR06UcK9Ku1J3TVrDVSCk71_WYc25ZnI |

Sites also offers the CNAME target `custom-domains.chatgpt.site.`. The existing A-record configuration is working; do not replace it unnecessarily or add a conflicting CNAME. Use DNS-only while validating the custom hostname unless the hosting provider explicitly requires otherwise. Resolve conflicting apex A/AAAA/CNAME only after inspecting them. `www.tngo.tv` must be separately attached/validated before advertising it.

Required secure access: Cloudflare API token scoped to tngo.tv with Zone DNS Edit and Zone Read, supplied through a secure environment/credential facility, never in chat, Git or logs. Existing owner authorization covers the transition. No further permission question is needed once the credential is available.

## Zoho address inventory

All requested addresses are planned; no mailbox, alias or group has been created yet.

| Address | Intended responsibility |
| --- | --- |
| operations@tngo.tv | Operational incidents, provider alerts and release coordination |
| sales@tngo.tv | Commercial and sponsorship enquiries |
| info@tngo.tv | General enquiries |
| support@tngo.tv | Account, viewing and Academy assistance |
| brands@tngo.tv | Brand onboarding and official channels |
| creators@tngo.tv | Creator onboarding and submissions |
| content@tngo.tv | Editorial and content review |
| privacy@tngo.tv | Restricted privacy requests |
| copyright@tngo.tv | Restricted rights and takedown requests |

Create these as role addresses with named responsible recipients. Select licensed mailboxes, shared inboxes, groups or aliases according to the actual Zoho plan and access requirements; nine addresses do not necessarily require nine individual licences. Keep privacy/copyright access limited to responsible staff. Support and operations need ownership and follow-up tracking, not just forwarding.

After the owner adds Zoho, obtain the domain-verification TXT and the exact MX, SPF and DKIM values from that tenant's Admin Console. Values depend on the account/data centre; do not guess generic Zoho records. Create recipients before moving MX. Maintain one SPF record, including only authorized senders; retain Clerk's separate authentication-mail records. Start DMARC monitoring with a working designated report receiver, then tighten enforcement after validating every sender. No invented verification token, selector or report recipient is supplied here. [Zoho domain setup](https://www.zoho.com/mail/help/adminconsole/add-domains.html), [delivery setup](https://www.zoho.com/mail/help/adminconsole/configure-email-delivery.html).

Verify inbound delivery, outbound From/reply identity, SPF/DKIM/DMARC alignment, restricted group access and bounce handling for all nine addresses. These are pending tests, not a claim that mail works. Preserve old addresses with aliases/forwarding where the owner has existing mail. Map existing hello@ links to info@ after acceptance. Update privacy/copyright legal contacts through a new reviewed policy revision, without rewriting archived acceptance evidence.

## Ordered cutover and rollback

1. Website hostname activation is complete. Both hosts returned HTTP200 to curl HEAD on 24 September. Earlier Python GET probes returned403; normal browser/GET acceptance remains required. Retain DNS records and capture the remaining zone configuration once DNS-capable access is available.
2. Prepare Clerk primary-domain change, new DNS certificates, publishable key and social-provider callbacks together. Store keys only in hosted secret settings. Test sign-in, sign-up, sign-out, recovery and return destinations on the new domain. Follow [Clerk domain migration](https://clerk.com/docs/guides/development/deployment/changing-domains).
3. Update metadataBase, sitemap/robots and customer origin/return checks; inspect Stripe test success/cancel URLs, Drive/YouTube OAuth callbacks, media-processing callbacks and Stream allowed origins. Permit both verified domains during overlap where supported. Existing Stream assets require review as well as new-upload defaults.
4. Complete Zoho setup and delivery checks, then update public contact destinations. Do not turn business-mail aliases into app transactional senders without a separately verified sending integration.
5. Run the complete verifier and local browser checks; publish the validated source through the existing Sites hosting workflow. Check login, private learner video, public video, installs, forms and policy paths on tngo.tv against the deployed release.
6. Add old-host redirects only after new-host acceptance. Preserve paths/query strings for ordinary GET/HEAD navigation. Keep webhook/callback endpoints valid during provider migration; never blindly redirect POSTs or authentication callbacks. Verify no loop and keep old-domain TLS valid.
7. Update external profiles and installed-app guidance. Existing PWA installations and local storage do not automatically transfer between origins; expect new-domain sign-in/install.

Rollback: keep the old Site domain, DNS records and previous deployment reference throughout overlap. If application acceptance fails before cutover, retain v86 and the working old origin. After cutover, reverse redirects before restoring the former canonical origin and coordinated Clerk/provider settings. Reverting a website version alone does not undo DNS, Clerk keys or mail routing.

## Operations centre and remaining completion work

Use the existing Studio as the operations centre. Consolidate failed processing/ingest, rights holds, policy activation/receipt health, enquiry assignment, test payments, backup/restore status and provider playback alerts. Zoho supplies correspondence; an address alone does not implement incident ownership, escalation or audit history.

The shared receipt persistence service exists in checkpoint 6d18b77. Accounts and Studio still need connected adapters; Legal activation and real-account testing remain open. Domain/mail work and Mux research do not close those gates. No live billing, new media publication or provider migration is implied by this checkpoint.
