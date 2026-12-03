# Group B residual pixels

The first count is the merged checker against each approved state export, including the corrections at #300 (33545683). The next count compares the live panel and controls after neutralizing only the bound film picture and applying the approved marker art. Zero is required for visual sign-off. Screenshots show the approved export, the live player and the adjusted residual mask in red.

| State | Width | Figma frame | Checker | Residual | Film and controls | Panel | Navigation | Related | Other | Brands icon |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [added](added-1440.png) | 1440 | 488:734 | 655532 | 246 | 22 | 223 | 0 | 1 | 0 | — |
| [added](added-1920.png) | 1920 | 489:1320 | 1376129 | 480 | 256 | 223 | 0 | 1 | 0 | — |
| [added](added-390.png) | 390 | 490:1949 | 68939 | 443 | 282 | 158 | 0 | 3 | 0 | 0 |
| [age](age-1440.png) | 1440 | 488:1048 | 741717 | 75 | 22 | 52 | 0 | 1 | 0 | — |
| [age](age-1920.png) | 1920 | 489:1634 | 1548714 | 309 | 256 | 52 | 0 | 1 | 0 | — |
| [age](age-390.png) | 390 | 490:2347 | 68781 | 285 | 282 | 0 | 0 | 3 | 0 | 0 |
| [cart-error](cart-error-1440.png) | 1440 | 488:1189 | 821510 | 224 | 22 | 201 | 0 | 1 | 0 | — |
| [cart-error](cart-error-1920.png) | 1920 | 489:1775 | 1623307 | 458 | 256 | 201 | 0 | 1 | 0 | — |
| [cart-error](cart-error-390.png) | 390 | 490:2530 | 69033 | 537 | 282 | 252 | 0 | 3 | 0 | 0 |
| [dealer-chosen](dealer-chosen-1440.png) | 1440 | 488:889 | 682517 | 75 | 22 | 52 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-1920.png) | 1920 | 489:1475 | 1456554 | 309 | 256 | 52 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-390.png) | 390 | 490:2146 | 68838 | 342 | 282 | 57 | 0 | 3 | 0 | 0 |
| [dealer-nearest](dealer-nearest-1440.png) | 1440 | 488:805 | 684119 | 77 | 22 | 54 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-1920.png) | 1920 | 489:1391 | 1458476 | 311 | 256 | 54 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-390.png) | 390 | 490:2041 | 68867 | 371 | 282 | 86 | 0 | 3 | 0 | 0 |
| [dealer-sent](dealer-sent-1440.png) | 1440 | 488:973 | 756172 | 130 | 22 | 107 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-1920.png) | 1920 | 489:1559 | 1544929 | 364 | 256 | 107 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-390.png) | 390 | 490:2251 | 68839 | 343 | 282 | 58 | 0 | 3 | 0 | 0 |
| [detail](detail-1440.png) | 1440 | 488:666 | 646599 | 113 | 22 | 90 | 0 | 1 | 0 | — |
| [detail](detail-1920.png) | 1920 | 489:1252 | 1365436 | 347 | 256 | 90 | 0 | 1 | 0 | — |
| [detail](detail-390.png) | 390 | 490:1860 | 68834 | 338 | 282 | 53 | 0 | 3 | 0 | 0 |
| [dots](dots-1440.png) | 1440 | 488:608 | 920401 | 23 | 22 | 0 | 0 | 1 | 0 | — |
| [dots](dots-1920.png) | 1920 | 489:1194 | 1742038 | 257 | 256 | 0 | 0 | 1 | 0 | — |
| [dots](dots-390.png) | 390 | 490:1781 | 68781 | 285 | 282 | 0 | 0 | 3 | 0 | 0 |
| [state-unavailable](state-unavailable-1440.png) | 1440 | 488:1119 | 773717 | 75 | 22 | 52 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-1920.png) | 1920 | 489:1705 | 1565994 | 309 | 256 | 52 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-390.png) | 390 | 490:2439 | 68782 | 286 | 282 | 1 | 0 | 3 | 0 | 0 |

[Residuals by panel element and Figma node](panel-residuals.json) · [Film and marker paint](film-residuals.json) · [Redacted service receipt](published-film-contract.md)

The film column measures the native marker paint, rounded media corners and film edges after applying a single rounded mask. Marker geometry stays at the signed-off coordinates. The panel column includes control edges, native glyph paint left by the checker, and placeholder labels. The approved 56 × 46 Back to video targets and their × glyphs are measured separately in the detail states.

The merged checker handles declared content-bound text slots and browser letter edges. At the identical paused moment, three additional captures changed only the video element: black, white and the approved media fill (#2a2e2b). The neutral capture moved the decoded object outside the video element using object-position while preserving all overlaid DOM. Black/white probes identified pixels to which decoded content contributed. Only inside the approved film slot, the neutral capture was compared to the native frame with the film-slot placeholder labels replaced by its solid fill and the two marker patches drawn from the approved same-width reference. The original state panel takes precedence. Opaque controls and boundaries remain compared. Outside that slot the merged checker mask is used unchanged. No colour tolerance or whole-panel exemption was applied.

The corrected phone navigation scanline is opaque. The navigation and Brands icon columns measure it and the icon against the updated phone exports. Related includes the remaining media size-label ink pixels that the checker did not exempt.
