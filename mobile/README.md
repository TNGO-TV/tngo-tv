# TNGO phone app

This is the TNGO phone app for Saturday testing. It talks only to the test site at https://tngotv.com. It does not change https://tngo.tv.

What you can do in this build:

- Browse founding brands.
- Open Films (16:9), Stories (9:16) and Flares (4:5 photos). Flares stay hidden until the PostHog flag `flares` is on, or `flares-` plus that brand's name is on. Empty rows stay hidden.
- Play a public film. The picture comes from the same signed playback the website uses.
- Sign in with an email code when the test Clerk key is on the build. The key is stored by Clerk in the phone's secure store.
- Use the words under the icons: Flip, Hit, Miss and Bunker. Hit, Miss and Bunker stay on the phone until the Flares board is connected.
- The app icon is the G mark. The phone header uses the G. The full TNGO wordmark is for a later TV app, after this phone build is accepted.

Stripe stays in test mode. This build cannot charge a card. Buying a film inside an app store still needs the owner's decision.

Payments, names and emails are not sent to analytics. PostHog, when the project key is saved as a GitHub secret named `POSTHOG_PROJECT_KEY`, runs in the EU and masks inputs. Surveys the owner creates in that PostHog project can appear for testers. An answer that contains an email address is dropped.

## Run the preview on a computer

From this directory, with Node 22.13 or newer:

```sh
npm ci
npm run typecheck
npm test
```

Set `EXPO_PUBLIC_TNGO_DATA=fixture` to use the offline preview and its bundled test clip instead of tngotv.com.

## Install it on an Android phone

The preview build is an internal Android APK. It does not go to the Play Store. iOS needs the owner's Apple Developer account; do not share that password.

1. Add a GitHub secret named `EXPO_TOKEN` (from an Expo account).
2. The test Clerk publishable key should already be the GitHub secret `TEST_CLERK_PUBLISHABLE_KEY`. Do not paste it into chat.
3. Run the "TNGO app preview" workflow by hand. It builds an Android APK for tngotv.com and does not deploy the website.

The phone build is not a store release.
