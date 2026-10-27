# T1-B: Emails

Depends on #61/#66. Adds one template file each for invite, welcome, verification fallback, course receipt, upload published, upload needs changes and feedback received. Every template has plain text, the existing TNGO logo at its natural aspect and one safe-origin action. Clerk still owns verification. Welcome is sent only after committed invite acceptance; the queue uses the invite template after this package.

## Wording
All subjects and action labels are OWNER TO CONFIRM. The preview is layout evidence only: no mail was sent and no transaction/invitation was fabricated.

## Screenshots
[Foundations](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=60-2). Seven HTML templates rendered locally at both widths:
- [Invite 390](screenshots/invite-390.png) · [1440](screenshots/invite-1440.png)
- [Welcome 390](screenshots/welcome-390.png) · [1440](screenshots/welcome-1440.png)
- [Verification 390](screenshots/email-verification-390.png) · [1440](screenshots/email-verification-1440.png)
- [Course receipt 390](screenshots/course-receipt-390.png) · [1440](screenshots/course-receipt-1440.png)
- [Upload published 390](screenshots/upload-published-390.png) · [1440](screenshots/upload-published-1440.png)
- [Needs changes 390](screenshots/upload-needs-changes-390.png) · [1440](screenshots/upload-needs-changes-1440.png)
- [Feedback 390](screenshots/feedback-received-390.png) · [1440](screenshots/feedback-received-1440.png)

## Blocked / dependencies
Real SES delivery is unaccepted without the bindings/readiness in #66. Thread 2 must call `sendTngoEmail` for committed upload review transitions. Thread 3 must call course receipts after confirmed Stripe test enrolment and deduplicate webhook retries. The API is `sendTngoEmail(env, kind, {to,url,accountUserId})`; use the server-verified recipient subject so staff and changed-address preferences are honored once #73 is integrated. These hooks are outside this thread's publication/Academy ownership.

Template tests cover safe origins, escaping, one action, plain text and preference behavior. Full aggregate verification is in T1-F. Draft, unmerged, not deployed.
