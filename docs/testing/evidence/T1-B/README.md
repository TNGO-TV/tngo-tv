# T1-B: Transactional emails

Depends on #61 and #66. Wording: OWNER TO CONFIRM for every template.

## Blocked
SES runtime bindings are absent in this build environment. Real delivery cannot be accepted until Dot connects the existing SES sender. Clerk continues to own verification emails.

## Needs from thread 2
Call sendTngoEmail(env, 'upload-published', {to, url}) or 'upload-needs-changes' after committed review transitions. URLs must be on the TNGO origin; never put private review notes in analytics.

## Needs from thread 3
Call sendTngoEmail(env, 'course-receipt', {to, url}) only after confirmed Stripe test payment/enrolment. Avoid duplicate sends on webhook retries.
