# Brand page: how it works (owner OK on layout, 23 Oct)

Figma: 02 Brand pages. Template 55:14 / 55:306 / 55:554; brand frames 94:2441 onwards; supply map 81:2287.

## 1. Scrolling and where media lands (phone)
- The header stays at the top and the bottom bar stays at the bottom. The page scrolls vertically between them.
- **Banner:** full-width 9:16 picture, with name, mark, Follow and Play over its lower part.
- **Rows:** Films, then Stories, then Flares. Each row scrolls **sideways** and snaps to one full-width tile at a time. No half tiles.
- **Tap a Film:** the player opens. It goes full screen when the phone is turned sideways.
- **Tap a Story:** a full-screen 9:16 viewer opens. Swipe up for the next Story, down for the previous one, and tap X to return to the same place on the page.
- **Tap a Flare:** the Flare view opens, with Hit, Miss, Flip and Bunker.
- About, then Links & contact, then the footer.
- Coming back to the page returns you to the same scroll position.

## 2. Responsive (one page, four sizes)
| Width | Films per row | Stories per row | Flares per row | Banner |
|---|---|---|---|---|
| Phone < 768 | 1 (swipe) | 1 (swipe) | 1 (swipe) | 9:16 |
| Tablet 768–1199 | 2 | 3 | 2 | 16:9 |
| Desktop 1200–1919 | 4 | 6 | 4 | 16:9 |
| TV 1920+ | 4 | 6 | 4 | 16:9, with remote-control focus rings |

Test at these widths: 360, 390, 430, 768, 1024, 1440 and 1920.

## 3. Speed targets (checked on every pull request)
| Measure | Target |
|---|---|
| Lighthouse mobile score | 90 or higher |
| Largest picture on screen (the banner) | under 2.0 s on 4G |
| Layout shift | under 0.05 |
| Page JavaScript before anything is tapped | under 150 KB |
| Video starts after tapping Play | under 1 s |

## 4. How we make it fast
1. **Cache the page at Cloudflare's edge.** Today the page is set to `force-dynamic`, so every visit rebuilds it from the database. Instead, cache the page HTML and clear that cache only when the brand publishes a change.
2. **Pictures are sized for the screen.** Every picture is served as WebP or AVIF at the exact tile size for that screen width, using `srcset`. Picture URLs carry a version number so they can be cached long-term (`immutable`).
3. **Load the banner first, the rest as you scroll.** The banner is preloaded because it is the largest thing on screen. Everything below the first screen loads lazily, as the visitor scrolls near it.
4. **Space is reserved before media loads.** Each tile has a fixed shape (16:9, 9:16 or 4:5), so nothing jumps around while pictures arrive.
5. **No video loads until someone taps Play.** Tiles show Mux still images (signed and cached). The video player code (hls.js) is only downloaded when the player opens. Mux adjusts the video quality to the connection speed. The page connects early to the Mux streaming address, so playback starts faster.
6. **Fonts:** Plus Jakarta Sans is served from our own site, limited to 3 weights, preloaded, and set to show text immediately while the font loads (`font-display: swap`).
7. **Rows build in stages.** The first 2 rows are built on the server. The rest are built as they come into view. Each row shows at most 12 tiles, followed by "More".
8. **Speed is measured and enforced.**
   - Lighthouse runs on every pull request, and the PR fails if the score drops below 90.
   - Real visitor speed is recorded anonymously in PostHog.
