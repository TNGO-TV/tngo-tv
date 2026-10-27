# T1-A: Invite-only beta gate

Adds owner-issued, 14-day single-use invitations, server-assigned onboarding destinations, a persisted/rate-limited waitlist and a default-on beta gate. Brand grants consume the existing channel invitation and membership atomically. Tokens use fragments and HttpOnly cookies; D1 stores hashes. Pending invitations open signup only; identity headers never grant beta administration. The gate runs before public caches. Legal pages and provider callbacks stay independent of browser Clerk authentication.

## Implemented and checked locally
- Owner-only invite/paste, resend/revoke, status and brand selection.
- Expiry, revocation, concurrent single use, wrong-email and URL/body role tampering tests.
- Browser signup/email verification through Clerk; actual Creator/Instructor/Viewer onboarding routes.
- Gate on/off, cache isolation, verified TV bearer admission and anonymous request limits.
- Public access renders at 390, 1440 and 1920 with no horizontal overflow. See screenshots below. These are public-page captures, not forged owner sessions.

## Blocked
A real isolated Clerk owner/invitee session is unavailable for signup/acceptance and private UI screenshots. SES delivery depends on T1-A2's existing sender bindings. No real invitation delivery is claimed. Keep Draft until live acceptance, CI and private visual comparison pass.

## Needs from thread 4
Browser session/cookie contract: GET `/api/beta/access`; POST `/api/beta/invitation` with a fragment token; POST `/api/beta/accept`. Read-only `/api/mobile/v1/session` remains available. Integrate native Clerk bearer identity for role/admission APIs without weakening browser authorized-party checks; opaque verified D1 device tokens are admitted only on viewer APIs. Links default to web signup when the app is absent. No URL or client metadata selects a role.

## Figma and evidence
[Signup desktop](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-411) · [Signup phone](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-463) · [Foundations](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=60-2)

[390](screenshots/request-access-390.png) · [1440](screenshots/request-access-1440.png) · [1920](screenshots/request-access-1920.png)

Migration: 0100. Full aggregate verification evidence is in T1-F. Implemented/tested locally; unmerged; not deployed. OWNER TO CONFIRM: Request access, Access requested, Invitation unavailable, Send, Resend, Revoke.
