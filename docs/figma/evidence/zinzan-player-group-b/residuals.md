# Published Film artwork and breakpoint verification

All 27 Chromium comparisons have zero remaining non-exempt pixels under the recorded artwork, bound-copy and letter-edge rules. All 162 marker boxes matched the approved 1/64 CSS-pixel grid. The unchanged full-frame checker includes the decoded HLS film against a design placeholder. Its counts and the handoff calculation are reported alongside the reconciled results.

| State | Width | Handoff head residual | Full-frame checker | Handoff calculation on this revision | Non-exempt |
| --- | ---: | ---: | ---: | ---: | ---: |
| [added](added-390.png) | 390 | 443 | 68,830 | 61 | 0 |
| [added](added-1440.png) | 1440 | 246 | 655,359 | 43 | 0 |
| [added](added-1920.png) | 1920 | 480 | 1,375,960 | 43 | 0 |
| [age](age-390.png) | 390 | 285 | 68,783 | 14 | 0 |
| [age](age-1440.png) | 1440 | 75 | 741,717 | 1 | 0 |
| [age](age-1920.png) | 1920 | 309 | 1,548,718 | 1 | 0 |
| [cart-error](cart-error-390.png) | 390 | 537 | 68,829 | 60 | 0 |
| [cart-error](cart-error-1440.png) | 1440 | 224 | 821,359 | 43 | 0 |
| [cart-error](cart-error-1920.png) | 1920 | 458 | 1,623,160 | 43 | 0 |
| [dealer-chosen](dealer-chosen-390.png) | 390 | 342 | 68,783 | 14 | 0 |
| [dealer-chosen](dealer-chosen-1440.png) | 1440 | 75 | 682,517 | 1 | 0 |
| [dealer-chosen](dealer-chosen-1920.png) | 1920 | 309 | 1,456,558 | 1 | 0 |
| [dealer-nearest](dealer-nearest-390.png) | 390 | 371 | 68,812 | 43 | 0 |
| [dealer-nearest](dealer-nearest-1440.png) | 1440 | 77 | 684,119 | 3 | 0 |
| [dealer-nearest](dealer-nearest-1920.png) | 1920 | 311 | 1,458,480 | 3 | 0 |
| [dealer-sent](dealer-sent-390.png) | 390 | 343 | 68,784 | 15 | 0 |
| [dealer-sent](dealer-sent-1440.png) | 1440 | 130 | 756,117 | 1 | 0 |
| [dealer-sent](dealer-sent-1920.png) | 1920 | 364 | 1,544,878 | 1 | 0 |
| [detail](detail-390.png) | 390 | 338 | 68,787 | 18 | 0 |
| [detail](detail-1440.png) | 1440 | 113 | 646,517 | 1 | 0 |
| [detail](detail-1920.png) | 1920 | 347 | 1,365,358 | 1 | 0 |
| [dots](dots-390.png) | 390 | 285 | 68,783 | 14 | 0 |
| [dots](dots-1440.png) | 1440 | 23 | 920,401 | 1 | 0 |
| [dots](dots-1920.png) | 1920 | 257 | 1,742,042 | 1 | 0 |
| [state-unavailable](state-unavailable-390.png) | 390 | 286 | 68,784 | 15 | 0 |
| [state-unavailable](state-unavailable-1440.png) | 1440 | 75 | 773,717 | 1 | 0 |
| [state-unavailable](state-unavailable-1920.png) | 1920 | 309 | 1,565,998 | 1 | 0 |

Each image contains the original approved frame, the unmodified Chromium screenshot and the reconciled difference mask. The full-frame checker still reports the superseded marker coordinates in the original phone and TV layouts. The six measured boxes in every capture were compared independently to the replacement marker references. [Per-frame counts and actual boxes](comparison.json) · [Approved marker geometry](approved-markers.json)

## Reconciliation

The handoff calculation leaves 1–61 pixels per frame after the artwork fixes. All 444 are accounted for. The original references, full-frame checker and earlier results remain available for review. [Handoff results](https://github.com/TNGO-TV/tngo-tv/blob/bb92065d9dcaa3340876c79faee07756262c5807/docs/figma/evidence/zinzan-player-group-b/residuals.md)

- **99 placeholder pixels.** The original phone tracking reference has type under the second marker. An isolated native Figma export places the same marker at the approved fractional origin on the film fill. The report compares every pixel of both marker rectangles against the neutral film capture, including opaque centers and antialiased edges.
- **252 dismissal pixels.** Added and Cart error each retain the visible × named Back to video. Their six older exports omit its 42 ink pixels. The comparison applies the owner-approved Product detail glyph at the matching 56 × 46 control position and checks every replacement pixel against the actual screenshot. [Dismissal ruling](https://github.com/TNGO-TV/tngo-tv/pull/285#issuecomment-7373242600)
- **84 letter-edge pixels.** Independent native and Chromium glyph probes confirm a coverage transition in both renderings. At each pixel the native probe matches the original reference, and removing the glyph exposes the same substrate in both engines. At least one glyph has fractional coverage. Geometry and computed typography are checked separately.
- **9 bound-copy pixels.** The bottom fractional row of a product-title box retains three pixels of real product copy in each of three phone captures. Replaying the approved title in the actual live binding reproduces the reference exactly at those pixels. The static artwork and typography remain compared. [Per-pixel text evidence](letter-and-copy-probes.json)

## Scope

The ordinary signed-in Film route issued one Mux playback authorization. Desktop Chromium decoded locally supplied HLS from the tracked 1920 × 1080 film. The same mounted media element and source survived the 390 → 1440 → 1920 → 390 sequence while paused, playing, and while product detail was open from either state. The tests check all four painted edges, both approved source centers, focus return and playback restoration. Both the frame control and the keyboard shortcut enter fullscreen with the overlay. Real iPhone Safari, real Android Chrome, a physical TV remote and hosted Mux delivery were not exercised in this run. The previous three-service fragrance receipt stands.

[Test and reproduction instructions](../../../../tests/figma/zinzan-player/README.md) · [Native probes](probes) · [Prior service receipt](published-film-contract.md)
