# T1-E: Anonymous beta funnel

Depends on T1-A/A2/B/C/D. Implementation in progress.

## Needs from threads 2, 3, 5
Call recordBetaFunnel(db, env, event, accountUserId) only after the relevant committed success. Events: onboarding_completed, first_play (actual player start), first_flare (published), first_enrol (committed enrolment). Do not call on page visits or failed requests. No PII goes to PostHog.

## Blocked
Cross-thread success hooks and real US PostHog project delivery must pass acceptance. This environment has no documented analytics project binding available for a real delivery check. No production settings are changed.
