# T4-B: Native beta access

Depends on #30. Implemented against THREAD 1 PR #61's documented Mobile contract, at `docs/testing/evidence/T1-A/README.md`.

- Protected screen children mount only after `/api/beta/access` explicitly permits them (gate off or accepted). Missing/failed/malformed responses fail closed. Authentication remains reachable.
- The access request uses the existing session bearer, with no identity/origin forgery or cookie fallback. Native never assigns roles.
- Android intent filter claims only `https://tngo.tv/beta/invite`. Custom links use `tngo-preview://beta/invite#invite=…`.
- A validated link opens a native invitation prompt, then continues the fragment token through the website's HttpOnly-cookie signup/acceptance flow. The user signs in on the app afterwards. Tokens are not API request bodies, navigation params, persistent storage or analytics values. They are cleared on background/unmount/continuation.

TypeScript, native lint and 83 mobile tests passed after integrating the latest #30 lifecycle fixes. Web export passed. [390 capture](gate-390.png) / [1440 capture](gate-1440.png) show the actual fail-closed state with network deliberately blocked; no API success was fabricated and Home did not mount. [Signup phone reference](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=193-463). This native access prompt has no separate accepted Figma frame and is not claimed visually accepted.

## Needs from thread 1

1. Expose the documented GET `/api/beta/access` to the App's Clerk bearer, including gate state for anonymous visitors; return `{gate,accepted,role,next}`. Include owner/staff allowance server-side.
2. Serve `/beta/invite#invite=…` and complete invitation cookie exchange/signup/acceptance on the website. No native role parameter is sent.
3. Confirm native Clerk authorized-party support. Acceptance is bound to a verified invited account, never just possession of a URL.

## Needs from thread 6 / release owner

Publish Android `.well-known/assetlinks.json` for `com.tngotv.viewer.preview` with the preview signing certificate fingerprint from the authorized EAS build. This PR does not touch hosting or production. Without verified domain association, HTTPS links correctly stay on the website; automatic installed-app opening is unverified.

## Blocked

No EAS identity/APK/device; THREAD 1 API and web handler are present in the later T1-D stack (#73); the exact browser contract uses `#invite=…`, and owner/staff access returns `/studio`. The app is aligned to that source. Native bearer compatibility and deployment remain unverified. Production-component regression coverage confirms that missing, failed and denied access states never mount protected children. No live invite, expired/revoked invite or native deep-link acceptance is claimed. Keep draft.

OWNER TO CONFIRM: Continue on web, Check access, Close. Existing labels Join TNGO, Request access, Sign in are reused.
