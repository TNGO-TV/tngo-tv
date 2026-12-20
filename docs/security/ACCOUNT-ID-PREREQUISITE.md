# Account-ID prerequisite

This branch is the compatibility base for Web Trigger cutover and the separate contact scrub. It does not contain or apply migration 0245. Migration 0246 is additive and must run before the scrub. A journal entry alone does not override every migration runner: the scrub lane should renumber its unmerged migration after 0246, or the release owner must explicitly enforce the dependency on both existing and fresh databases. Do not run a lexically sorted 0245 scrub before this prerequisite. No production migration, mapping, deletion or deployment is performed by this PR.

## Ownership

Operational authorization uses the verified server-context `account_user_id`, never a request email, matching contact value, or a subject masquerading as email. Channel membership and Academy enrolment records already have subjects. Organization memberships and television device/progress records gain nullable subject columns. Null means unbound and grants no access. Existing records and contact values are preserved.

Newsletter consent is carried forward only through durable preference receipts where one subject has exactly one preference and that preference has exactly one subject. Ambiguous or receipt-free records are preserved unbound; they are not automatically adopted by a newly signed-in account sharing a contact address. New consent stores no contact in its legacy column. Subject-scoped version and idempotency receipts prevent an old subscribe replay undoing a newer unsubscribe.

## Explicit mapping before activation

The release owner must review exact legacy record IDs against verified identity-provider subjects. Never infer this mapping from an email lookup. Prepare `scripts/account-id-binding-plan.mjs` input with entries containing `table`, `recordId`, `accountUserId` and `evidenceReference`. The evidence reference identifies the reviewed identity proof, not its private contents. The script emits reviewed statements for one atomic `D1Database.batch`; it does not connect to any database. Do not issue them individually or send SQLite BEGIN/COMMIT to D1. The exported SQL wrapper is used only for disposable SQLite transaction proof. Existing conflicting bindings and missing rows abort the transaction. Each mapping creates a durable provenance row. Account export includes these records and account erasure purges the subject-scoped binding rows. Apply reviewed mappings through the separately authorized release procedure before switching traffic.

First-time Studio bootstrap uses the separately configured `TNGO_BOOTSTRAP_OWNER_ACCOUNT_ID` (opaque exact subject), in addition to the authenticated owner allowlist. The old bootstrap email setting cannot grant ownership.

An `organization_memberships` mapping does not alone confer owner rights: the sign-in owner's explicit subject allowlist, organization, role and active status must still pass. Provider cutover cannot silently associate an old Clerk subject with a new Trigger subject. Any cross-provider migration needs separately reviewed identity evidence and coordinated ownership/enrolment migration; this branch does not guess or rewrite subjects.

Television tokens with no verified binding must be explicitly mapped or reapproved from the authenticated account. Legacy anonymous instructor applications require an explicit reviewed record-to-subject mapping; an email match or a claim token alone no longer claims them. Accepted invitations remain keyed by their recorded subject. Pending email-delivered invitations still require both their existing signed-in verified-address proof and secret token; without that proof they fail closed and must be reissued through an account-bound invitation workflow before a contact-free cutover. No privilege is inferred from a pending invitation email.

The active Academy instructor, brand-capacity, platform social-link and Broadcast audit triggers carry a separate `actor_account_user_id`. Authorization never compares blank/redacted contact fields; historical attribution stays unchanged. Creator subscription admission also uses its verified subject rather than a second contact comparison.

## Third-party boundaries

Academy enrolment, library, lesson access and consent do not require an email. Hosted Stripe checkout can collect its own payer address; a verified address is optionally supplied only to Stripe, never substituted with an opaque subject. Instructor application contact fields and pending invitation delivery are business intake/delivery data, not operational membership keys. Their later retention/redaction policy belongs to the separate scrub lane. No executive-vault read capability is added.

## Rollback and release order

1. Merge this prerequisite and review identity bindings.
2. Rebase the separate Web auth cutover and Zero-PII branches without discarding their changes. Reconcile any shared owner/newsletter files against this account-ID contract.
3. In a disposable D1 database, apply this migration, reviewed fixture bindings and the final scrub, then exercise both this prerequisite application and the cutover application. The tests in this PR simulate contact removal against real migrations; they cannot establish compatibility with an unpublished final 0245 migration.
4. Keep this account-keyed application as the rollback target after a scrub. Do not roll back to an older email-keyed application. Keep additive columns and mapping evidence; do not reverse them or restore contact data merely to roll back code.

Source checks and disposable D1 evidence are not production acceptance. Exact deployed migration order, the final 0245 artifact, live provider identities and existing account mappings require release readback before activation.

## Verification boundaries

The prerequisite tests exercise the real Studio guard, newsletter service, device resolver, invitation access and Academy lesson handlers with migrated disposable databases. The mounted production Worker test also exercises the public-profile save endpoint through a signed-in browser context and native local D1: unbound membership denial, explicit atomic mapping, idempotent mapping replay, conflicting mapping rejection, same-contact/different-subject denial and successful saves before and after contact removal. Only the identity-provider ingress is synthetic in that local run; no live provider or production session is claimed. Historical migration rehearsals retain and compare the original populated rows and independent publication guards.

Existing account-erasure logic continues to report unknown or immutable shared-history references as pending; this prerequisite does not claim a new complete retention policy for shared actor attribution. Final scrub/retention changes must reconcile the new actor ID columns explicitly rather than silently dropping audit evidence.

A synthetic delayed-payment regression opens an Academy checkout under the original opaque subject, changes the requesting identity to a different provider subject, and then delivers the signed fixture payment twice. The original checkout/session/provider metadata remain unchanged, exactly one enrolment belongs to the original subject, the replacement and unrelated subjects cannot read it, and a verified fixture refund revokes access. This proves preservation, not cross-provider entitlement reassignment. Reassignment of outstanding checkouts and existing enrolments still requires an executable reviewed mapping plus post-cutover payment/refund rehearsal before release. The newsletter regression separately proves that replaying an old opt-in cannot undo a newer unsubscribe.
