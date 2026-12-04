# TNGO player embeds

Paste the following at the player position. Replace the two placeholders with the client's TNGO publishable key and the official-channel media ID. The wrapper reserves its dimensions before the script loads.

```html
<div style="width:100%;aspect-ratio:16/9;min-height:270px">
  <script
    async
    src="https://tngo.tv/embed.js"
    data-key="CLIENT_PUBLISHABLE_KEY"
    data-video="TNGO_VIDEO_ID"
  ></script>
</div>
```

The client site's content security policy must permit scripts and frames from `https://tngo.tv`. The script requests the frame when its slot becomes visible. The iframe sends the embedding origin as its referrer. A missing referrer, an unapproved origin or an unknown key is refused. TNGO also sends a per-response `frame-ancestors` policy for the verified origin. The publishable key identifies the client and can appear in the client's HTML.

## Channel and store configuration

Use the existing Channel Studio upload and public-release workflow for each client's own verified, active channel. Use the official-channel media ID for both the snippet and the Zin.Zan timeline. The same public release and signed playback readiness checks govern the channel player and its embeds. The embed checks channel ownership before requesting a signed manifest.

Configure these hosted settings separately from the repository.

| Setting                        | Value                                                                                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TNGO_EMBED_CLIENTS`           | JSON object indexed by client publishable key. Each entry contains a stable `channelId` and an `origins` array of exact HTTPS origins, including any nondefault port and omitting trailing slashes. Remove an entry to refuse new embeds. |
| `TNGO_ZINZAN_ENABLED`          | Only the string `true` enables the integration.                                                                                                                                                                                           |
| `ZINZAN_TIMELINE_URL`          | HTTPS base URL for the Zin.Zan API.                                                                                                                                                                                                       |
| Per-store `ZINZAN_<STORE>_KEY` | The store's Zin.Zan publishable key. Put this setting's **name** in the corresponding client's `zinzanKeySetting`. Set `storeOrigin` to the exact HTTPS origin of the store's Rig cart.                                                   |

Provision shopping for a store's confirmed merchandise catalog consistent with TNGO's existing firearms and ammunition sales policy. Zin.Zan owns product confirmation. TNGO requests `GET /v1/zinzan/timeline?video=...` with the store's `X-Zinzan-Key` and verified embedding `Origin`. Successful responses must identify the requested video. The player uses half-open millisecond intervals, opens product details on demand and hands the cart action to the returned store URL. Playback continues independently of timeline failures.

## Browser proof

From the repository root, run `node scripts/cloud-verify.mjs`, then `python tests/embed/browser_proof.py`. The browser proof uses Python Playwright, Chromium and FFmpeg. It runs the production Worker with local Miniflare, repository D1 migrations, two channel fixtures, a fake Stream service and a fake Zin.Zan API. All media segments come from the repository's 1920×1080 Film fixture.

## Player wording

The product dialog shows “Cart” for the store cart action. A refused embed shows “This video isn't available here.” for a wrong site, wrong key, private video, or another channel's video.
