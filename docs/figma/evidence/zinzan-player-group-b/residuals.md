# Group B residual pixels

The first count is the merged checker against each approved state export, including the corrections at #300 (33545683). The next count compares the live panel and controls after neutralizing only the bound film picture and applying the approved marker art. Zero is required for visual sign-off. Screenshots show the approved export, the live player and the adjusted residual mask in red.

| State | Width | Figma frame | Checker | Residual | Film and controls | Panel | Navigation | Related | Other | Brands icon |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [added](added-1440.png) | 1440 | 488:734 | 655928 | 914 | 355 | 558 | 0 | 1 | 0 | — |
| [added](added-1920.png) | 1920 | 489:1320 | 1376427 | 1921 | 1362 | 558 | 0 | 1 | 0 | — |
| [added](added-390.png) | 390 | 490:1949 | 69876 | 1818 | 722 | 1093 | 0 | 3 | 0 | 0 |
| [age](age-1440.png) | 1440 | 488:1048 | 742454 | 1039 | 354 | 684 | 0 | 1 | 0 | — |
| [age](age-1920.png) | 1920 | 489:1634 | 1548978 | 1672 | 1362 | 309 | 0 | 1 | 0 | — |
| [age](age-390.png) | 390 | 490:2347 | 69145 | 1087 | 722 | 362 | 0 | 3 | 0 | 0 |
| [cart-error](cart-error-1440.png) | 1440 | 488:1189 | 821629 | 615 | 355 | 259 | 0 | 1 | 0 | — |
| [cart-error](cart-error-1920.png) | 1920 | 489:1775 | 1623328 | 1622 | 1362 | 259 | 0 | 1 | 0 | — |
| [cart-error](cart-error-390.png) | 390 | 490:2530 | 69761 | 1703 | 722 | 978 | 0 | 3 | 0 | 0 |
| [dealer-chosen](dealer-chosen-1440.png) | 1440 | 488:889 | 682848 | 633 | 354 | 278 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-1920.png) | 1920 | 489:1475 | 1456787 | 1641 | 1362 | 278 | 0 | 1 | 0 | — |
| [dealer-chosen](dealer-chosen-390.png) | 390 | 490:2146 | 68840 | 782 | 722 | 57 | 0 | 3 | 0 | 0 |
| [dealer-nearest](dealer-nearest-1440.png) | 1440 | 488:805 | 684423 | 608 | 354 | 253 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-1920.png) | 1920 | 489:1391 | 1458682 | 1616 | 1362 | 253 | 0 | 1 | 0 | — |
| [dealer-nearest](dealer-nearest-390.png) | 390 | 490:2041 | 68869 | 811 | 722 | 86 | 0 | 3 | 0 | 0 |
| [dealer-sent](dealer-sent-1440.png) | 1440 | 488:973 | 756522 | 707 | 354 | 352 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-1920.png) | 1920 | 489:1559 | 1545182 | 1716 | 1362 | 353 | 0 | 1 | 0 | — |
| [dealer-sent](dealer-sent-390.png) | 390 | 490:2251 | 68913 | 855 | 722 | 130 | 0 | 3 | 0 | 0 |
| [detail](detail-1440.png) | 1440 | 488:666 | 646995 | 781 | 355 | 425 | 0 | 1 | 0 | — |
| [detail](detail-1920.png) | 1920 | 489:1252 | 1365734 | 1788 | 1362 | 425 | 0 | 1 | 0 | — |
| [detail](detail-390.png) | 390 | 490:1860 | 69771 | 1713 | 722 | 988 | 0 | 3 | 0 | 0 |
| [dots](dots-1440.png) | 1440 | 488:608 | 920504 | 356 | 355 | 0 | 0 | 1 | 0 | — |
| [dots](dots-1920.png) | 1920 | 489:1194 | 1742043 | 1363 | 1362 | 0 | 0 | 1 | 0 | — |
| [dots](dots-390.png) | 390 | 490:1781 | 68783 | 725 | 722 | 0 | 0 | 3 | 0 | 0 |
| [state-unavailable](state-unavailable-1440.png) | 1440 | 488:1119 | 774092 | 677 | 354 | 322 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-1920.png) | 1920 | 489:1705 | 1566268 | 1682 | 1362 | 319 | 0 | 1 | 0 | — |
| [state-unavailable](state-unavailable-390.png) | 390 | 490:2439 | 68866 | 808 | 722 | 83 | 0 | 3 | 0 | 0 |

[Residuals by panel element and Figma node](panel-residuals.json) · [Redacted service receipt](published-film-contract.md)

The film column includes the white and accent circle paint around the approved markers, the media-slot corners, the TV rightmost film column and the fractional bottom row of the phone film. Marker geometry stays at the signed-off coordinates. The panel column includes control edges, native glyph paint left by the checker, and placeholder labels. The approved 56 × 46 Back to video targets and their × glyphs are measured separately in the detail states.

The merged checker handles declared content-bound text slots and browser letter edges. At the identical paused moment, three additional captures changed only the video element: black, white and the approved media fill (#2a2e2b). The neutral capture moved the decoded object outside the video element using object-position while preserving all overlaid DOM. Black/white probes identified pixels to which decoded content contributed. Only inside the approved film slot, the neutral capture was compared to the native frame with the film-slot placeholder labels replaced by its solid fill and the two marker patches drawn from the approved same-width reference. The original state panel takes precedence. Opaque controls and boundaries remain compared. Outside that slot the merged checker mask is used unchanged. No colour tolerance or whole-panel exemption was applied.

The corrected phone navigation scanline is opaque. The navigation and Brands icon columns measure it and the icon against the updated phone exports. Related includes the remaining media size-label ink pixels that the checker did not exempt.
