# Zin.Zan player frame exports

Use these full-size PNGs for the Group B phone comparisons on `/watch/films/[itemId]`. Each phone frame ends three quarters of a pixel into its final scanline. The 1× Figma export gives that row RGBA (5, 7, 5, 191). Compositing on the frame’s Foundation page fill `#0B0D0C` gives opaque RGB (7, 9, 7) across all 390 columns. The Added and Cart error exports include the approved visible Back to video control from the [cart dismissal references](../zinzan-cart-dismissal/README.md). Desktop and TV detail exports were already opaque.

| State                 | Main-file frame                                                                     | 1× opaque export                 |
| --------------------- | ----------------------------------------------------------------------------------- | -------------------------------- |
| dots-390              | [490:1781](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1781)   | [PNG](dots-390.png)              |
| detail-390            | [490:1860](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1860)   | [PNG](detail-390.png)            |
| added-390             | [490:1949](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1949)   | [PNG](added-390.png)             |
| cart-error-390        | [490:2530](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2530)   | [PNG](cart-error-390.png)        |
| dealer-nearest-390    | [490:2041](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2041)   | [PNG](dealer-nearest-390.png)    |
| dealer-chosen-390     | [490:2146](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2146)   | [PNG](dealer-chosen-390.png)     |
| dealer-sent-390       | [490:2251](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2251)   | [PNG](dealer-sent-390.png)       |
| age-390               | [490:2347](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2347)   | [PNG](age-390.png)               |
| state-unavailable-390 | [490:2439](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2439)   | [PNG](state-unavailable-390.png) |
| detail-1440           | [488:666](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-666)     | [PNG](detail-1440.png)           |
| detail-1920           | [489:1252](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1252)   | [PNG](detail-1920.png)           |
| approved-dots-390     | [611:12814](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=611-12814) | [PNG](approved-dots-390.png)     |

Use the original Dots state for its page shell and the approved 00:03 marker references for marker positions. On the full 1920 × 1080 film, Fishing float is centred at (597, 399) and Fragrance at (904.5, 648). Both circles in each marker share that centre. The phone marker reference is included above. [Desktop 611:12899](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=611-12899) · [TV 611:12988](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=611-12988) · [Marker approval](https://github.com/TNGO-TV/tngo-tv/pull/285#issuecomment-7363709723)

## Product detail dismissal

The visible **×** has the accessible name **Back to video**. The target is anchored inside the panel’s right inset and centred on the product label. Its frame-relative bounds are in CSS pixels.

| Width | Control node                                                                    |    x |       y | Width | Height |
| ----: | ------------------------------------------------------------------------------- | ---: | ------: | ----: | -----: |
|   390 | [627:188](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=627-188) |  298 | 455.875 |    56 |     46 |
|  1440 | [627:191](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=627-191) | 1264 |     171 |    56 |     46 |
|  1920 | [627:194](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=627-194) | 1736 |     179 |    56 |     46 |

The Player thread owns pointer, keyboard and TV remote verification in the live dialog. Activating the control should dismiss the panel and return focus to the opening marker, or to the player when the marker has expired. Resume playback if the film was playing before the panel opened. [Owner ruling](https://github.com/TNGO-TV/tngo-tv/pull/285#issuecomment-7373242600)
