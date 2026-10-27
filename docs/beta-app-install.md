# Install TNGO on Android

Distribution is blocked: there is no completed APK or install link yet. These steps apply once the completed internal Android build link is attached to the app PR.

1. Open the Android install link in the app PR on your phone.
2. Download the APK.
3. Open the downloaded file. If Android asks, allow installation from that browser.
4. Tap **Install**, open **TNGO**, and sign in with your invited email.

## Build handoff

Use `mobile/`, Node 22.23.4, and the EAS `preview` profile. It requests internal distribution and an Android APK. Only public configuration belongs in `app.json`; signing keys and credentials stay in EAS.

The 26 October 2026 night run checked EAS CLI identity: **Not logged in**. `expo.owner` and `expo.extra.eas.projectId` are absent. No Expo token was printed or changed. The public Clerk development key must match the approved beta identity provider; no native sign-in acceptance is established.

Required before a build can run:

- An authorized EAS session and the existing Expo organization/project identity.
- The preview environment's public Clerk key and native application configuration.
- The preview Android signing configuration in EAS.

From the configured project, run `eas build --platform android --profile preview --non-interactive`. Attach only the completed build's APK/install URL. A bundle export or queued build is not an APK.

## iOS

**Blocked.** Apple credentials already existing in EAS cannot be verified while EAS is unauthenticated. No Apple credentials were requested or created, and no TestFlight build/upload was attempted. The existing simulator profile is not TestFlight distribution.

## Scope

No server package, service, workflow, signing credential, production setting or secret was changed. The app beta is approved for building, but the missing EAS identity still prevents execution.
