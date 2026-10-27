# T5-C Flare polish

Create Flare stores crop offsets as fractions of width and exports source coordinates, so resizing preserves the chosen pixels. Pinch gestures use a stable two-pointer baseline and retain their anchor; previews use the same crop. Enter opens the image chooser. Publishing remains fixed above the phone navigation, including safe areas.

Flip uses a phone sheet and a desktop/TV dialog, with modal focus, remote arrows, Escape and focus restoration. Navigation icons are exact local Figma assets; the canonical lime round + is retained.

| Surface | Figma | 390 | 1440 | 1920 |
| --- | --- | --- | --- | --- |
| Create Flare | [20:433 / 20:514 / 20:580](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=20-433) | [Phone](create-390.png) | [Desktop](create-1440.png) | [TV](create-1920.png) |
| Flip and navigation | [Feed / Icon Add 56:185](https://www.figma.com/design/GmK6DCo7cOCda91drHKmGT?node-id=2-11) | [Phone](flip-390.png) | [Desktop](flip-1440.png) | [TV](flip-1920.png) |

Two source-crop invariant tests pass. Browser evidence covers View/Create, visibility, save-time edit freezing, image/alt association through reorder/removal, actual touch pinch, resizing, chooser keyboard activation and modal navigation. Data is intercepted locally; no post or image is created on a deployed site.

Type-check, lint and production build pass. The earlier complete-suite attempt hit its deadline without a failing case; final verification is recorded on the PR. No migrations, production, workflows, Odoo or secrets changed.

Remote Back now closes the active modal and restores its trigger, while Backspace inside editable fields remains native. `t5-flip-sheet.mjs` verifies arrows, Escape and Back at all three widths. The saved crop/reorder/freeze workflow is reproducible through `tests/browser/t5-crop-workflow.mjs`.

Final full local verification passes: 3,998 tests, 3,973 passed, 25 skipped, zero failures, plus identity/type-check/lint/build. The combined UI captures under T5-F show C's controls/icons with A/B/D/E applied. Exact-head GitHub verification remains blocked before jobs start; local results are not substituted for CI.
