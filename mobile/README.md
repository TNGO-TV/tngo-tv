# TNGO phone app

This is the TNGO phone app for Saturday testing. It talks only to the test site at https://tngotv.com. It does not change https://tngo.tv.

What you can do in this build:

- Browse founding brands.
- Open Films (16:9), Stories (9:16) and Flares (4:5 photos) on the brand screen that is already in the app. Empty rows stay hidden. A PostHog flag named `flares`, or `flares-` plus that brand's name, can hide Flares for one brand. When the flag is not set, published Flares stay visible.
- Play a public film. The picture comes from the same signed playback the website uses.
- Sign in with an email code when the test Clerk key is on the build. The key is stored by Clerk in the phone's secure store.
- Use the words under the icons on the film player: Flip, Hit, Miss and Bunker. Stories stay 9:16. Flares stay 4:5 on the brand row.
- The app icon is the G mark. The phone header uses the G. The full TNGO wordmark is for a later TV app, after this phone build is accepted.

Stripe stays in test mode. This build cannot charge a card. Buying a film inside an app store still needs the owner's decision.

Payments, names and emails are not sent to analytics. PostHog, when the project key is saved as a GitHub secret named `POSTHOG_PROJECT_KEY`, runs in the US and masks inputs. Surveys the owner creates in that PostHog project can appear for testers. An answer that contains an email address is dropped.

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

## Repeat the journeys

Maestro flows live in `.maestro/`. They need Maestro and an Android emulator, plus an installed preview build (`com.tngotv.viewer.preview`). From this directory:

```sh
maestro test .maestro
```

The flows cover brands, account, Films, Stories and Flares on the brand row, and the words Flip, Hit, Miss and Bunker on the film player. They do not open a separate Flare screen. They do not deploy the website and they do not use an Apple account.

## Flares frames

Figma file `LrmLv0ZJTxj9ILILjCwULx` has the Flares listing: phone `42:573`, laptop `42:616`, and TV `42:662`. The website page at `/watch/short-form` follows those frames. Phone uses the G mark. Laptop and TV use the TNGO wordmark. The listing is 9:16 published short films.

The phone app does not open a separate Flare screen. Those frames are the website listing, not a 4:5 photo with Flip, Hit, Miss and Bunker. Flares stay on the existing brand row.
