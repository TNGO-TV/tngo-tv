# T4-B: Native beta access

Depends on #30. Consumes THREAD 1 PR #61's documented browser access DTO, at `docs/testing/evidence/T1-A/README.md`.

- The whole page, including header feedback and native playback, is gated. Protected screen children mount only after `/api/beta/access` explicitly permits them (gate off or accepted). Missing/failed/malformed responses fail closed. Authentication remains reachable.
- The access request uses the existing session bearer, with no identity/origin forgery or cookie fallback. Native never assigns roles.
- Android intent filter claims only `https://tngo.tv/beta/invite`. Custom links use `tngo-preview://beta/invite#invite=…`.
- A validated link opens a native invitation prompt, then continues the fragment token through the website's HttpOnly-cookie signup/acceptance flow. The user signs in on the app afterwards. Tokens are not API request bodies, navigation params, persistent storage or analytics values. They are cleared on background/unmount/continuation.

TypeScript, native lint and 112 mobile tests passed after integrating the latest #30 lifecycle fixes. Web export passed. [390 capture](gate-390.png) / [1440 capture](gate-1440.png) show the actual fail-closed state with network deliberately blocked; no API success was fabricated and Home did not mount. [Signup phone reference](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-463). This native access prompt has no separate accepted Figma frame and is not claimed visually accepted.

## Needs from thread 1

1. Expose the documented GET `/api/beta/access` to the App's Clerk bearer, including gate state for anonymous visitors; return `{gate,accepted,role,next}`. Include owner/staff allowance server-side.
2. Serve `/beta/invite#invite=…` and complete invitation cookie exchange/signup/acceptance on the website. No native role parameter is sent.
3. Confirm native Clerk authorized-party support. Acceptance is bound to a verified invited account, never just possession of a URL.

## Needs from thread 6 / release owner

Publish Android `.well-known/assetlinks.json` for `com.tngotv.viewer.preview` with the preview signing certificate fingerprint from the authorized EAS build. This PR does not touch hosting or production. Without verified domain association, HTTPS links correctly stay on the website; automatic installed-app opening is unverified.

## Blocked

No EAS identity/APK/device; THREAD 1 API and web handler are present in the later T1-D stack (#73); the exact browser contract uses `#invite=…`, and owner/staff access returns `/studio`. The app is aligned to that source. Native bearer compatibility and deployment remain unverified. Production-component regression coverage confirms that missing, failed and denied access states never mount protected children. No live invite, expired/revoked invite or native deep-link acceptance is claimed. Keep draft.

OWNER TO CONFIRM: Continue on web, Check access, Close. Existing labels Join TNGO, Request access, Sign in are reused.

The merged App source is `4faf027b` from #30. After a verified grant, background/error revalidation retains the editor component in a hidden, inaccessible subtree with native mutations disabled and playback released. An explicit server denial discards it. Initial missing/error/denied access never mounts it. This preserves the Flare crop/draft across a native gallery permission/picker round trip without showing stale authorized content. The executed component regression covers all these transitions and the public sign-in screen.

No browser Origin/Sec-Fetch-Site headers or invitation cookie are manufactured by native code. The gate activity context is a UI lifetime control, not authorization. Every read/write still requires the shared server's authentication and permission checks.

Actual unavailable native sign-in rendering remains reachable through the closed gate: [390](sign-in-unavailable-390.png) / [1440](sign-in-unavailable-1440.png), beside [App sign-in 82:14111](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=82-14111). No Clerk session or verification success was simulated. Web and Android/iOS bundle exports passed for this merged source.

The latest T1-D evidence explicitly documents a browser session/cookie contract. Native bearer admission is a remaining integration requirement, not an already accepted API capability. Late initial-link promises cannot restore an invitation after a background transition; only a fresh foreground URL event can reopen it.

Final web and Android/iOS JavaScript exports used `--no-bytecode`; earlier merged source `9ad5ba86` passed Hermes exports. Neither is an APK. The full repository verifier remains incomplete as recorded in T4-G; no current exact-head full-suite pass is claimed.
