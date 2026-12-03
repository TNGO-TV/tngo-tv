# Published Film player comparison

**Keep the current web player.** On both engines, moving between the phone and desktop layouts while paused at 00:03 reset the player to idle at 00:00 and removed both product dots. The responsive layout keys FrameView by the selected frame, which remounts the player. Video.js also transferred 48,506 additional bytes of JavaScript after Play. Neither sample established a repeatable startup improvement.

## Reproduce the comparison

The handoff is `bb92065d9dcaa3340876c79faee07756262c5807`. Comparison source is `44aebcd3569856e79ea0f0f80f5e753c90503269`, tree `dec941bc9cb41eedb942bb4aa07eee78bf809aa3`. Open Watch, select the published Film, then compare the normal URL with that same URL plus `?player=videojs`. Both use the same film, authorization endpoint, overlay, progress and shopping services. The opt-in arm loads @videojs/react and @videojs/hlsjs-video 10.7.1 on authorized Play. Expo remains the native player. The checker build and commands are in [the fixture directory](../../../../tests/figma/zinzan-player).

## Picture and interaction

At viewport widths of 390, 1440 and 1920 CSS pixels, the hydrated Film measured 350 × 196.875, 1280 × 720 and 1760 × 990. With scripts blocked and a generic desktop hint, the same frame measured 346.656 × 195, 1280 × 720 and 1280 × 720. The server-rendered player reserves the contained picture before requesting media on Play. Four colored source edges were visible after decoding, after a resize within the layout, and in fullscreen. At 00:03, the two centers mapped back to (597, 399) and (904.5, 648) within 0.05 displayed CSS pixels. The Film and Story use scoped contain rules in their shared player and fullscreen surface. Story uses a 9:16 frame and decoded its own 1080 × 1920 portrait test asset.

All 27 side-by-side images show current on the left and Video.js on the right. All 162 marker boxes matched. Every arm-to-arm image and every candidate-to-handoff live image had zero differing pixels. The handoff's comparison to the approved design still has 23–537 non-exempt pixels per frame. See [all captures](states), [pixel and marker counts](states.json), [Film bounds and marker coordinates](film-lifecycle.json), [Film edge samples and breakpoint resets](painted-edges.json) and [Story measurements](story.json).

On desktop Chromium 154.0.8037.57, both engines passed seeking, captions, mute, keyboard controls, simulated remote navigation, signed-endpoint retry and saved progress after reload. Opening a product paused playback. Back to video restored the product's focus, time and previous playing or paused state. The fullscreen root includes the product overlay. Real iPhone Safari, real Android Chrome and physical remote hardware were unavailable. See [controls](controls.json) and [Watch entry](watch-entry.json).

## Cold playback

Six fresh Chromium contexts per batch alternated engines on the same unthrottled loopback HLS media with the browser cache disabled. Time starts at Play and ends at the first presented decoded frame. JavaScript sizes are CDP encoded transfer bytes. Both arms used the checker's authorized film, a real disposable Worker-issued Mux token and a locally delivered HLS segment. The founding-brand pack and live Mux CDN were unavailable.

| Final run set | Current | Video.js |
| --- | ---: | ---: |
| First frame, three runs (ms) | 196.6, 210.1, 95.2 | 213.8, 108.2, 196.1 |
| Median (ms) | 196.6 | 196.1 |
| JavaScript before Play (bytes) | 287,817 | 287,817 |
| JavaScript after Play (bytes) | 176,875 | 225,381 |
| Rebuffers / total stalled time | 0 / 0 ms | 0 / 0 ms |

The earlier batch had median first-frame times of 80.5 and 211.9 ms respectively. Both batches are retained in request order. See [final runs](performance.json) and [preliminary runs](preliminary-performance.json).

## Access, service journey and release order

The restricted visitor test showed the join prompt without a playback request. The published public-preview fixture permits guest playback. Signed-in Watch exposed the published Film and opened its ordinary detail URL. On a separate compatibility build with Studio #297, exact 1920 × 1080 Film detail and signing both returned 200. A swapped 1080 × 1920 Film, a 1280 × 720 Film and an unmeasured Film each returned 404 from both routes with no player. The old source-gate harness expects a 200 placeholder on a direct ineligible detail route. Studio now filters that record before detail rendering.

The candidate replay used TNGO/D1, Tank/FastAPI/PostgreSQL 16 and Zin.Zan/D1. Guest account returned 401. Signed-in account, published listing, signed playback and fragrance timeline returned 200. The service supplied no tracking coordinates for that SKU. Two concurrent adds and an idempotent retry left one unit at revision one. Two permitted checkout submissions returned the same unpaid checkout. The Shopify adapter was offline. Cross-tenant negative cases retain the prior handoff receipt.

Tank was at c1d58a1dd9a63260e5a7c824e8f5f8aadf952e56. Zin.Zan used 6024ddaf95b818c5f70962b83dca5ac766dd332f plus Mux change 166409a3271603abf8c44095f556827a82993dd0, combined tree 5ed9d13cb207a9115c67afcd6bf06e8cb609260f. Studio #297 is in integration 1854698133e33ff075c183b793fca979f045198e. Keep Studio's gate and the existing #285 player as the release path. Leave the comparison branch unmerged. Head owns merge and deployment.
