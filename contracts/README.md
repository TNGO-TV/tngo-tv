# TNGO client contract

`tngo-platform.openapi.yaml` is the canonical client-facing API contract for the web,
Apple and Android applications. The production API will generate TypeScript, Swift and
Kotlin clients from this document; client projects must not invent their own response
shapes.

The first vertical slice is deliberately narrow:

1. authorise a television by QR/device code;
2. load the home catalogue;
3. request a short-lived signed playback session;
4. play one title with captions; and
5. persist progress so another device can resume it.

The media manifest is delivered directly by the selected video/CDN provider. TNGO's API
authorises playback and records state but is never placed in the high-bandwidth video path.
