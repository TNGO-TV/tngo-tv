# TNGO account cutover and workspace acceptance

Prepared 9 September 2026. Owner signup has been deliberately deferred by the owner. This document records remaining work; it does not certify a completed reset or production launch.

## Scope and current state

Use only Clerk application `app_3J5FDk6kQfWbfofchl1ZticbuWz` (TNGO TV) and this repository's existing Site. Its development instance had zero users at the last inventory. Refresh the inventory before any deletion because signup can occur meanwhile. Clerk administrator/dashboard accounts are separate from website users. Do not delete the owner's Clerk dashboard account, other Clerk applications, editorial channels, videos, course definitions or media storage.

The live inventory found no channel memberships, invitations, enrollments or checkout orders and one active TV device. Organization memberships, playback sessions, progress and device authorizations still need a complete live inventory. These are not all Clerk users: some are access grants or account-associated records in D1.

## Cutover sequence after signup resumes

1. Verify the new owner's subject and verified primary email in the dedicated TNGO instance. Bind that exact subject through `TNGO_CLERK_OWNER_USER_ID`; do not promote the first signup or an email match alone. An existing active owner membership, or the explicitly configured empty-site bootstrap, is also required.
2. Complete local owner sign-in, sign-out and return sign-in. Test Studio and `/studio/processing`, Channel Studio and Course Studio. A successful signup form alone does not prove backend privileges.
3. Production instance creation is complete. Finish its existing DNS, SSL, email and Google configuration. Development and production user IDs are distinct: verify and bind the production owner independently. Keep credentials in the correct environment settings.
4. Inventory remaining TNGO access immediately before the reset. Identify the replacement owner explicitly. Preserve a bounded recovery record in restricted storage, never in Git or logs. Do not assume the previous zero counts are still current.
5. Revoke old organization/channel access and pending invitations, expire outstanding device approvals, revoke existing devices, and revoke outstanding playback sessions. Device revocation alone does not invalidate a previously issued playback URL: media serving separately checks the playback session's `revoked_at` and expiry.
6. Remove old test account-associated viewing progress and progress event receipts together if starting viewing history fresh. The legacy TV progress tables are keyed by email; leaving them intact would make old history visible to a new account with the same email. Academy enrollments and orders use account ID plus email. Inventory them again and reconcile any new transactions before deletion; Stripe remains test-only.
7. Deploy the validated Clerk configuration and source through the existing Site workflow. Verify old hosted identity headers cannot authorize the protected browser/API routes. Do not re-enable legacy authentication as part of a fresh-start acceptance claim.
8. Verify the remaining account inventory, replacement owner access and the negative cases below. Record actual results and any retained audit records. Only then call the reset complete.

Steps 4–8 have not been executed. An automatic reset on server startup or migration is deliberately not included: it would erase accounts created during ordinary deployments.

## Workspace acceptance matrix

| Account or credential | Expected access | Must be denied |
| --- | --- | --- |
| Signed out | Public homepage, catalogue pages and signup | Account API, Studio and private workspace data |
| Viewer | Own account, eligible learning/library content, authenticated viewer APIs | Owner operations and unassigned channel/course workspaces |
| Explicit owner subject with active owner membership | Studio, operations and permitted owner workflows | Invalid session, unverified email, suspended owner membership |
| Brand/channel viewer | Read its assigned active channel workspace | Editing, publishing approval, another channel |
| Brand/channel editor | Edit its assigned active workspace | Owner-only approval and unassigned channels |
| Instructor editor | Edit courses for its approved instructor channel | Other instructors, owner review and publication approval |
| Revoked/suspended member | Ordinary viewer access only, if its Clerk account remains active | Former workspace data and mutation APIs |
| Same email, different Clerk subject | Only grants bound to its actual identity | Another subject's memberships or Academy records |
| Active TV token | Scoped TV catalogue, playback and progress | Owner approval, Studio and account management |
| Revoked TV token or playback session | No protected device/session access | Reuse of an old device token or playback URL |

Check API responses as well as visible links. The account page's workspace list is a convenience; each server route must enforce access independently. Operations currently requires the platform owner role; no separate operations-staff role has been introduced.

## Automated and manual evidence

The existing Clerk integration suite exercises verified session identity, explicit owner binding, exact channel membership, read-only permissions, instructor scope and revoked membership. Additional cases cover Clerk browser identity on the TV APIs, rejection of legacy identity and cross-origin browser writes, and continued D1 validation for opaque TV device tokens. Device credentials are not forwarded to Clerk.

Real development signup, password login, four-role separation and sign-out acceptance passed; see `clerk-release-acceptance-2026-09-09.md`. Production signed-in acceptance remains pending, and the personal owner walkthrough remains deferred. Complete the South Africa and international playback/network acceptance described in `docs/backend-infrastructure-2026-09-08.md`; authentication and permission tests do not measure encoding quality, startup latency, rebuffering or capacity.

Follow-up validation passed the full cloud verifier (35 test files, including 17 Clerk integration cases). Local HTTP checks returned 200 for signup; 307 for Studio, processing, Channel Studio and Course Studio; and 401 for account, brand session, instructor session and authenticated TV catalogue APIs when supplied only with legacy identity headers. These are local negative-access checks, not completed live-user acceptance.

## Owner inventory screen

`/studio/accounts` now provides a read-only inventory through the owner-only `/api/studio/account-inventory` endpoint. It separates active organisation/owner/channel grants, unexpired pending invitations, active unexpired devices, open device approvals, unrevoked unexpired playback sessions, viewing history, progress receipts, enrollments and checkout orders. It does not count Clerk registrations or delete accounts. Counts are timestamped and refreshed explicitly; failed refreshes clear the previous result rather than presenting it as current.

The endpoint returns aggregate counts without emails, tokens or individual account records. Organisation-scoped tables use the authenticated TNGO organisation; the legacy device/history tables belong to this dedicated Site database and have no organisation field. Tests execute the SQL against migrated SQLite, verify expired/revoked devices are excluded, exclude an unrelated fixture organisation from membership counts, and reject both anonymous and unprivileged callers. The page inherits the existing owner-only Studio layout. Live inventory is still pending the replacement owner and hosted cutover.
