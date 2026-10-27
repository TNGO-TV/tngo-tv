# T1-E: Anonymous US beta funnel

Depends on earlier T1 packages. Stores deduplicated stage counts in D1 and adds the owner `/studio/beta` funnel card. Delivery is fixed to US PostHog, uses a random anonymous identifier and event insert ID, disables person-profile creation and GeoIP, and sends no account/Clerk ID, email, path or IP. Failed delivery stays pending for retry. Invitation fragments are removed from analytics URLs and beta/account/feedback text is masked; browser analytics do not start on invitation/signup pages.

Wired after committed success: invite_sent, invite_accepted, signup_completed and feedback_sent. Signup completion is carried through verification/acceptance without selecting a role.

## Needs from threads 2, 3 and 5
Call `recordBetaFunnel(db, env, event, accountUserId)` only after the actual committed onboarding, first player start, first published Flare or first enrolment. Event names: onboarding_completed, first_play, first_flare, first_enrol. Do not emit on page visits or failed requests. These success transitions are owned by their corresponding threads, not patched here.

## Blocked
Those cross-thread success hooks and actual US PostHog delivery must pass acceptance. POSTHOG_PROJECT_KEY is not available to the isolated workspace for a real delivery check. Owner dashboard screenshots require a real Clerk owner session. No production setting/key or fabricated count was used.

Tests cover deduplication, invitation/account stage linking, pending retries and payload privacy. Migration: 0104. [Foundations](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=60-2). OWNER TO CONFIRM: Beta funnel and stage labels. Full aggregate verification is in T1-F. Draft, unmerged, not deployed.
