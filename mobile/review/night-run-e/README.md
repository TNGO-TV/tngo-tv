# T4-E: Expo push delivery

**Blocked — no push delivery is implemented or claimed.**

The integration base has no Expo push-token registration/unregistration endpoint or device-token table. Existing `/api/social/settings` settings in `social_profiles.settings_json` already cover follow/reply and other social notification preferences; reuse those controls. THREAD 1's later T1-D stack (#73) now documents `/api/account/preferences` with `notifications: {email,follow,reply,upload,course}`; reuse that server state for every send. The remaining API gap is authenticated Expo device-token registration/revocation. A focused search for Expo-token names alone did not detect the existing social settings; this correction supersedes that initial broad absence claim. The App cannot create server-owned notification preferences or durable token storage inside another thread's area, and THREAD 4 has no D1 migration range.

EAS is unauthenticated and the Expo project ID is unset, so project-scoped Android push-token acquisition and its credentials cannot be accepted. No project, credential or hosted setting was changed.

## Needs from thread 1

Document and expose an authenticated API to register and revoke an Expo device token for the current account. Reuse the existing T1-D account preference response and social settings, rather than adding another preference model. Bind ownership to the session, support sign-out/reassignment and token rotation, and reject registration for a different account. The mobile app must not submit an actor ID or infer notification preferences from device permission alone.

## Needs from event owners

| Event | Owner | Required authoritative event |
| --- | --- | --- |
| New follower | Thread 5 | Committed follow with recipient and permitted destination |
| Comment reply | Thread 5 | Committed permitted reply with recipient and destination |
| Upload published | Thread 2 | Publication approval/publish event, including trusted flow |
| Course receipt | Thread 3 | Confirmed paid enrolment / receipt event |

Event delivery must use current server preferences, not just the registration-time snapshot. Suppress banned/blocked content and personal message bodies in lock-screen payloads. Document stable event identity so retries do not create duplicate sends. Remove invalid tokens after Expo receipts report them invalid. No in-memory device registry or mobile-only preference mirror fulfils delivery.

## Native work after the contracts exist

Use Expo Notifications on the configured internal APK. Ask for notification permission in the app, register only after sign-in and consent, revoke on sign-out, refresh on token changes, and validate notification destination types before navigation. Confirm permission denial, preference opt-out, account switching and all four real event receipts on Android.

No fake send, invented notification, token, SDK-only scaffold or unverified success screenshot is supplied. Keep this package draft until device registration, preference enforcement and real event delivery pass.
