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
