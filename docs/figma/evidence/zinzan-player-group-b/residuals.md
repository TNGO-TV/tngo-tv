# Group B residual pixels

The first count is the merged checker against each approved state export, including the corrections at #300 (33545683). The next count compares the live panel and controls after neutralizing only the bound film picture and applying the approved marker art. Zero is required for visual sign-off. Screenshots show the approved export, the live player and the adjusted residual mask in red.

| State | Width | Figma frame | Checker | Residual | Film and controls | Panel | Navigation | Related | Other | Brands icon |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [added](added-1440.png) | 1440 | 488:734 | 655548 | 458 | 176 | 281 | 0 | 1 | 0 | — |
| [added](added-1920.png) | 1920 | 489:1320 | 1376145 | 568 | 286 | 281 | 0 | 1 | 0 | — |
| [added](added-390.png) | 390 | 490:1949 | 68939 | 466 | 305 | 158 | 0 | 3 | 0 | 0 |
| [age](age-1440.png) | 1440 | 488:1048 | 742351 | 861 | 176 | 684 | 0 | 1 | 0 | — |
| [age](age-1920.png) | 1920 | 489:1634 | 1548973 | 596 | 286 | 309 | 0 | 1 | 0 | — |
| [age](age-390.png) | 390 | 490:2347 | 69143 | 670 | 305 | 362 | 0 | 3 | 0 | 0 |
| [cart-error](cart-error-1440.png) | 1440 | 488:1189 | 821526 | 436 | 176 | 259 | 0 | 1 | 0 | — |
| [cart-error](cart-error-1920.png) | 1920 | 489:1775 | 1623323 | 546 | 286 | 259 | 0 | 1 | 0 | — |
| [cart-error](cart-error-390.png) | 390 | 490:2530 | 69033 | 560 | 305 | 252 | 0 | 3 | 0 | 0 |
| [dealer-chosen](dealer-chosen-1440.png) | 1440 | 488:889 | 682745 | 455 | 176 | 278 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-1920.png) | 1920 | 489:1475 | 1456782 | 565 | 286 | 278 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-390.png) | 390 | 490:2146 | 68838 | 365 | 305 | 57 | 0 | 3 | 0 | 0 |
| [dealer-nearest](dealer-nearest-1440.png) | 1440 | 488:805 | 684320 | 430 | 176 | 253 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-1920.png) | 1920 | 489:1391 | 1458677 | 540 | 286 | 253 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-390.png) | 390 | 490:2041 | 68867 | 394 | 305 | 86 | 0 | 3 | 0 | 0 |
| [dealer-sent](dealer-sent-1440.png) | 1440 | 488:973 | 756419 | 529 | 176 | 352 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-1920.png) | 1920 | 489:1559 | 1545178 | 641 | 286 | 354 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-390.png) | 390 | 490:2251 | 68911 | 438 | 305 | 130 | 0 | 3 | 0 | 0 |
| [detail](detail-1440.png) | 1440 | 488:666 | 646615 | 325 | 176 | 148 | 0 | 1 | 0 | — |
| [detail](detail-1920.png) | 1920 | 489:1252 | 1365452 | 435 | 286 | 148 | 0 | 1 | 0 | — |
| [detail](detail-390.png) | 390 | 490:1860 | 68834 | 361 | 305 | 53 | 0 | 3 | 0 | 0 |
| [dots](dots-1440.png) | 1440 | 488:608 | 920401 | 177 | 176 | 0 | 0 | 1 | 0 | — |
| [dots](dots-1920.png) | 1920 | 489:1194 | 1742038 | 287 | 286 | 0 | 0 | 1 | 0 | — |
| [dots](dots-390.png) | 390 | 490:1781 | 68781 | 308 | 305 | 0 | 0 | 3 | 0 | 0 |
| [state-unavailable](state-unavailable-1440.png) | 1440 | 488:1119 | 773989 | 499 | 176 | 322 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-1920.png) | 1920 | 489:1705 | 1566263 | 606 | 286 | 319 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-390.png) | 390 | 490:2439 | 68864 | 391 | 305 | 83 | 0 | 3 | 0 | 0 |

[Residuals by panel element and Figma node](panel-residuals.json) · [Film and marker paint](film-residuals.json) · [Redacted service receipt](published-film-contract.md)

The film column measures the native marker paint, rounded media corners and film edges after applying a single rounded mask. Marker geometry stays at the signed-off coordinates. The panel column includes control edges, native glyph paint left by the checker, and placeholder labels. The approved 56 × 46 Back to video targets and their × glyphs are measured separately in the detail states.

The merged checker handles declared content-bound text slots and browser letter edges. At the identical paused moment, three additional captures changed only the video element: black, white and the approved media fill (#2a2e2b). The neutral capture moved the decoded object outside the video element using object-position while preserving all overlaid DOM. Black/white probes identified pixels to which decoded content contributed. Only inside the approved film slot, the neutral capture was compared to the native frame with the film-slot placeholder labels replaced by its solid fill and the two marker patches drawn from the approved same-width reference. The original state panel takes precedence. Opaque controls and boundaries remain compared. Outside that slot the merged checker mask is used unchanged. No colour tolerance or whole-panel exemption was applied.

The corrected phone navigation scanline is opaque. The navigation and Brands icon columns measure it and the icon against the updated phone exports. Related includes the remaining media size-label ink pixels that the checker did not exempt.
