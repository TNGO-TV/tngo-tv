# T1-A: Invite-only beta gate

Implementation in progress. Not ready for release.

## Decisions made
- Reuse existing channel invitation and membership records for Brand beta grants, with a D1 transaction trigger for atomic acceptance.
- Tokens travel in fragments, then an HttpOnly SameSite cookie. Only SHA-256 digests are stored.
- BETA_GATE defaults on. Accepted beta grants bind to the verified account ID, not a URL role or email alone.
- OWNER TO CONFIRM: Request access, Invitation unavailable, Access requested, Send, Resend, Revoke.

## Blocked
- No SES sender implementation exists in the checked-out base under lib/server or worker. Connect the existing SES sender through EmailTransport; no secrets are read or changed. Invitations are not reported sent without provider acknowledgement.

## Design references
- [Signup desktop](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-411)
- [Signup phone](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-463)
- [Foundations](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=60-2)

## Mobile contract
- GET /api/beta/access: gate, accepted, role, next (authenticated account only).
- POST /api/beta/invitation {token}: validate a fragment token and set HttpOnly invitation cookie; no role accepted.
- POST /api/beta/accept {}: requires verified invited email and account; consumes cookie grant once and returns {role,next}. Brand grants use the existing channel membership.
- POST /api/beta/waitlist {email,role}: generic success; IP and email throttled.

## Implemented
- Owner-only /studio/beta with paste emails, per-send role and brand choice, resend/revoke, and invited/accepted/expired list.
- Public request form with persisted email/role and owner notification status.
- Invite fragment exchange, HttpOnly cookie, Clerk signup/email verification, atomic server-side role acceptance and onboarding destination.
- Gate runs inside verified Clerk identity context before any page cache. Owner/staff bypass; signed-in accounts require an accepted grant. Legal and age gate remain public; missing migrations fail closed.
- Existing Brand invitation entry cannot partially accept a beta-owned grant; legacy channel revocation closes pending beta grants.

## Validation
- 8 focused SQLite integration tests passed (see tests/beta-access.integration.test.mjs).
- Full verification and visual evidence pending; keep Draft until those and email integration pass.
- Additional Blocked: a verified Clerk owner session is required for authentic owner UI screenshots. No identity bypass was added.
