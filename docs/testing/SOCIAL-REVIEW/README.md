# Command review corrections

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

These are scoped corrections to draft PR32/33, not full Social or provider acceptance.

- SOCIAL-01: Save captures a stable picture snapshot, locks field/button editing, guards crop/drag/drop/remove handlers synchronously, and reconciles returned IDs by picture key plus crop values. Delayed-upload browser regression at 390/1440/1920 attempts reorder/removal/crop while pending, then reorders/removes/crops after saving and checks saved IDs, alt association and upload reuse. Test media exists only in intercepted browser requests; screenshots are taken before test images are added.
- SOCIAL-02: A shared link gate makes Reply and Notifications disabled, non-link controls in Part A. Part B enables them with its implemented handlers. Part A is not independently journey-complete; the two PRs remain dependent. The Part A browser check verifies disabled Notifications on all devices and disabled Reply on Flare detail, with no dead hrefs.
- SOCIAL-03 (PR33): Story Hit/Miss/Flip notify the owner with target_type=story through existing preferences. Bunker and reaction removal do not notify. Server tests cover enabled/disabled preferences, blocks, destination data, and private Bunker. A browser check verifies the notification marks itself read and opens the Story route on all three devices.
- SOCIAL-04: Create Flare has View/Create tabs below its title and Public/Followers buttons below the details. View previews the local crop and caption; Create restores editing. Visibility retains the server's public/followers values. Keyboard crop and drag/pinch remain supported; no numeric crop fields were added.

Validation provenance is committed in [VERIFICATION.md](./VERIFICATION.md): the completed pre-SOCIAL-05 full run passed 3,825 tests with zero failures and 23 skipped. The later SOCIAL-05 correction has a red-before/green-after retry regression, 14 passing focused tests, type-check and lint; its full suite has not been rerun. These are separate results, not an exact-head CI claim.

- SOCIAL-05 (PR33): notify only when the reaction INSERT actually changes one row. Identical Hit/Flip retries do not duplicate notices; removal/reinsertion permits one new notice.

Browser scripts are in tests/browser. Set TNGO_PLAYWRIGHT_MODULE to the installed cloud Playwright module when it is outside node_modules. Tests use the existing cloud Chromium and local port4173 with intercepted Social APIs. The part-a-controls script runs against Part A's disabled community flag. Captures use empty content, no invented posts/artwork. Old captures are superseded only for the controls corrected here.

Merged into integrate-lanes tip `353b07ca`. Remaining holds: denied approved icon download (HTTP403), missing private provider credentials, native Story/provider/deletion acceptance, populated Figma/journey parity, and OWNER-DEFAULTS confirmation for Settings `Unsaved changes` copy. Migration numbering 76–83 is registered on tip. No credentials, workflows, production data, merge or deployment changes from this lane.
