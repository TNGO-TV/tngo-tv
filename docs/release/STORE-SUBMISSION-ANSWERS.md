# TNGO TV store submission answers

**Draft for the release owner.** Use the copy blocks only after verifying the final signed archive, the live services it calls, and the statements below. Source, unit tests, a preview signature and a successful build are not store acceptance. Do not submit this file verbatim or commit reviewer credentials.

## Apple App Review notes

**Sign-in, Guideline 4.8** (confirm that Trigger is TNGO's own account system and the reviewed build has no third-party or social login):

> TNGO TV uses its own Trigger Customer Sign-In account system through OpenID Connect Authorization Code with PKCE. Use the supplied review account to sign in with email at the Trigger prompt. Passkey sign-in is available if enabled for the review account. No third-party social sign-in is offered in this build.

The public mobile client is `404840740061972995` at `https://customer-auth.tervory.com`, with callback `tv.tngo.app://auth/callback`. Apple's exception is for apps that exclusively use their own account setup and sign-in systems. Confirm the product configuration meets it; do not claim a review exemption determination.

**Community and commerce** (confirm the actual upload filter, report/block paths, moderation staffing, terms and storefront):

> TNGO TV covers sporting competitions and publishes media and member content. Use Report on a post and Block from a member's menu. Reports enter the Studio moderation queue for review and action. Contact details are available from the community and policy screens.

Add “Our staffed moderation response target is under 24 hours” only after the owner confirms coverage and escalation. Guideline 1.2 also requires objectionable-material filtering, timely response, blocking abusive users and published contact information. Test these separately.

> The Store opens an external shop for permitted non-regulated physical merchandise. The reviewed app does not offer regulated-item purchases. Academy lets members play eligible, previously acquired video content. This iOS build does not show links or prompts to buy digital Academy content.

Confirm the actual handed-off storefront and all iOS entry points before using this wording. Guideline 1.1 applies to reviewed content; copy does not establish eligibility. Prior-purchase access should be described as behavior, not a claim that the entire app qualifies as a Reader app under 3.1.3(a) or that a purchase exception under 3.1.1 applies.

**Account deletion, Guideline 5.1.1(v)** (confirm completion with an approved disposable account on the signed build):

> In the app, open Account → Delete account. Confirm by typing DELETE. The app requests deletion of the Trigger identity and vaulted contact record and clears that account's local encrypted-message keys and cache on confirmed completion. A pending or failed request is not displayed as completed. For the web route and retention exceptions, see https://tngo.tv/account/delete.

Verify both the native route and its signed-in web fallback, including the provider result, vault purge, account-scoped device cleanup, and disclosed retention exceptions. Do not claim immediate erasure of all copies or backups.

**Review login:** [Add the dedicated review account and any access instructions in the store's secure App Review Information fields.] Verify the account can reach the areas under review without private or customer data.

Source: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## US encryption export and App Store Connect

**Technical description for the responsible exporter to review:**

> The iOS app uses TLS for network transport and published, standard algorithms for end-to-end encrypted private messaging: Messaging Layer Security (RFC 9420) through OpenMLS, with ML-KEM-768 and X25519 key agreement, ML-DSA-44 signatures, ChaCha20-Poly1305 authenticated encryption and SHA-384. This code ships as a native library (TngoChatCore). Messages stored on the phone are sealed with AES-256-GCM through expo-crypto (Apple CryptoKit and the Android platform). Account credentials and keys use platform storage protections. The source declares ITSAppUsesNonExemptEncryption as true.

Confirm the exact archive's full encryption inventory and enabled features. Standard algorithms and the Apple flag do not determine ECCN, license eligibility, or filing obligations. Have the exporter assess EAR §740.17(b)(1) and, if applicable to the classification and distribution, furnish the required self-classification reporting and retain the receipt. Record the Apple export compliance result separately. Do not state that an exemption applies or that a filing was made without evidence.

Sources: [BIS License Exception ENC §740.17(b)(1)](https://www.bis.gov/learn-support/encryption-controls/license-exception-enc-740.17-b-1) and [Apple encryption documentation](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/).

## Apple privacy manifest and App Privacy labels

The source manifest lists **UserDefaults CA92.1** (app preferences) and **FileTimestamp C617.1** (files in the app container). Inspect the aggregated archive manifests, privacy report and SDK list separately. Required-reason API declarations do not replace App Privacy labels.

| Label        | Draft disclosure to verify against the release                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contact Info | Email address and phone number, and name where collected, linked to the account. Account functionality and security; also Developer's Advertising or Marketing if used for promotional news or product updates. The encrypted offsite vault does not make collection exempt. |
| User Content | Declare the actual public uploads, including photos/videos and other community content, and submitted reports where applicable. Do not treat public content or reports as end-to-end encrypted private messages.                                                             |
| Identifiers  | User ID linked to the account; declare device IDs if the app or its SDKs collect them.                                                                                                                                                                                       |

Inventory diagnostics, analytics, media and payment services; confirm purposes, linking, tracking and optional versus required collection before completing the form.

Source: [Apple App Privacy details](https://developer.apple.com/app-store/app-privacy-details/).

## Google Play Data safety and account deletion

- **Personal info:** Email address and phone number are required in the account sign-up journey with explicit Terms and communications consent. Consented contact records are encrypted and stored in a separate vault. Disclose account management, security/fraud prevention and applicable developer communications or marketing. Include account and device identifiers as actually collected.
- **User content:** Disclose public posts, media and reports according to actual flows. Exclude private E2EE content from collection only if the reviewed implementation meets Google's end-to-end encryption exception. Do not exclude associated metadata on that basis.
- **Encryption:** Select “encrypted in transit” only after verifying transport protection for all data the app collects or shares, including SDK traffic. Local platform storage protections and message E2EE do not establish encryption for every category.
- **Sharing:** Determine whether each transfer falls under a Google Play exception (for example, a qualifying service provider). Do not claim all data is unshared without that review.
- **Deletion:** Public URL: **https://tngo.tv/account/delete**. Verify the URL signed out, the in-app initiation path, and actual server/vault/device outcomes. Disclose delayed deletion, retention periods or legal exceptions accurately.

Sources: [Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469) and [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111).

## IARC content rating and Play target audience

- **Users interact: Yes.** Member posts, group rooms and direct messaging enable user interaction when present in the reviewed build.
- **Play intended audience: 18 and over**, if the release owner confirms the audience and age gate. This is separate from the completed IARC questionnaire and does not prescribe the rating assigned across regions.
- Answer the rest of the questionnaire for the full reviewed experience, including public media and user-generated content where asked. Do not omit content types to obtain a lower rating.

Sources: [Google Play content ratings](https://support.google.com/googleplay/android-developer/answer/9859655) and [target audience and app content](https://support.google.com/googleplay/android-developer/answer/9285070).
