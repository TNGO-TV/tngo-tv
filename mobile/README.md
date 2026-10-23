# TNGO phone app

This is the TNGO phone app. It talks only to the test site at https://tngotv.com. It does not change https://tngo.tv.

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

From this directory, with Node **22.23.4** (`mobile/.nvmrc`):

```sh
npm ci
npm run typecheck
npm test
npm run export
```

The app has no bundled catalogue, invented accounts, courses, lessons, or offline video. It always reads tngotv.com. Empty content rows stay hidden. Local verification uses injected HTTP responses; it does not send account messages or publish content.

Metro watches `../lib/domain` because the phone and website share the anonymous analytics policy. Keep the repository layout intact when building.

## Install it on an Android phone

The preview build is an internal Android APK. It does not go to the Play Store. iOS needs the owner's Apple Developer account; do not share that password.

1. In the owner's Expo account or organization, create or select the `tngo-mobile` project. Link its project ID in `expo.extra.eas.projectId` and its account/organization in `expo.owner`. These are public identifiers. Neither is currently configured in `app.json`.
2. Create an Expo access token with access to that project and save it directly as the repository's GitHub Actions secret `EXPO_TOKEN`. Do not share the token or an account password in chat.
3. Save the **publishable** key from the same Clerk development instance used by tngotv.com as `TEST_CLERK_PUBLISHABLE_KEY`. Enable that instance's native application support and email-code sign-in/sign-up. The app rejects live keys and stores its session in the phone secure store. Do not put a Clerk secret key in the app.
4. Configure the preview Android signing credentials in EAS before a non-interactive build. EAS can generate and manage the keystore; no Play Store or Apple account is needed for an internal APK.
5. After screen approval, the owner must explicitly approve the Android test workflow/build. The existing `TNGO app preview` workflow currently selects floating Node 22; it needs an approved update to 22.23.4 before use. No workflow was edited or run for this checkpoint. The EAS profiles themselves pin Node 22.23.4.
6. An approved build uses `eas build --platform android --profile preview`. Wait for successful completion before sharing its install link. The existing workflow uses `--no-wait`, which only queues a build and is not proof that an installable APK exists.

The app contains no Mux signing keys. tngotv.com must issue signed playback and thumbnail URLs after its existing publication and rights checks. These provider credentials stay on the server. Stripe remains test-only; the app has no payment entrypoint.

Setup references: [Expo CI prerequisites](https://docs.expo.dev/build/building-on-ci/) and [Clerk Expo setup](https://clerk.com/docs/expo/getting-started/quickstart).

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
