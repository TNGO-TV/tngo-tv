# Published-film Group B comparisons

Use a disposable checkout with the repository dependencies, Chromium, FFmpeg and the approved main-file PNG and JSON exports. Build the signed-in film fixture in that checkout.

```sh
bash scripts/sites-env.sh -- node tests/figma/zinzan-player/build.mjs
```

Run the checker separately for each mapped state. It clears its output directory at startup. Copy each result before starting the next state.

```sh
for state in dots detail added cart-error dealer-nearest dealer-chosen dealer-sent age state-unavailable; do
  node scripts/figma-check.mjs --page '/watch/films/[itemId]' --state "zinzan.$state" --references "$REFERENCE_DIR"
  mkdir -p "$EVIDENCE_DIR/$state"
  cp -R artifacts/figma-check/. "$EVIDENCE_DIR/$state/"
done
```

The disposable Worker migrates and seeds its local database, authorizes the checker member for the film and signs its Mux manifest. Chromium decodes a segment generated from the checked-in 1920×1080 clip with a differently coloured stripe along each edge. Only the checker build supplies fishing and fragrance moments. Playwright intercepts the fixture segment and cart response. The five checkout previews open independently against the selected approved layout. They exercise the presentation only. No external store, dealer lookup, transfer or payment runs in these comparisons.

The owning services still need to authorize a timeline and cart for the same film, channel binding and store, and return a typed checkout step and transition result. The ordinary application build accepts no checker event and has no fixture shopper credential.

After the shared Studio eligibility PR lands, run `node tests/figma/zinzan-player/source-gate.mjs` after the fixture build to compare valid, wrong-shape and same-ratio/wrong-size records through the authenticated Worker.

At 00:03 both fixture products use the same normalized coordinates at every width. Production positions come from the selected film’s timed tracking data. The owner approved the two source centres (597, 399) and (904.5, 648) in the full 1920×1080 fixture. The three marker references are 611:12814, 611:12899 and 611:12988. The 27 mapped state exports retain their original node IDs and artwork. Report their raw results alongside the marker check against the corrected references.

After building the fixture, run `node tests/figma/zinzan-player/breakpoints.mjs` to exercise the current published Film on one page through phone, desktop, TV and back to phone. It checks media identity, signing count, source integrity, visible tracking, focus and playback continuity in Chromium.

To reproduce the reconciled artwork comparison, set `TNGO_FILM_VISUAL_PROBES=1` in the nine-state checker loop above. Store the output for each state in a separate directory under `EVIDENCE_DIR`. Then run the following command with Python, NumPy and Pillow installed.

```sh
python tests/figma/zinzan-player/visual-report.py "$EVIDENCE_DIR" "$REPORT_DIR"
```

The checker still emits its original screenshot, geometry, typography, difference mask, counts and exit status. The optional Film probes additionally record browser marker geometry, video-only matte captures, ink-isolation captures and the complete replay of approved text in bound slots. The report requires all 27 states. It fails on any outstanding artwork pixel or unapproved geometry or typography difference.

For the authorized hosted demo, run `node tests/figma/zinzan-player/hosted-demo.mjs` with the production PR build, Chromium’s normal trusted certificate store and outbound Mux access. The test substitutes the public 1080p demo URL in a successful member endpoint response. It counts hosted manifests, segments and decoded frames at each width. Account-specific Mux signing is a separate integration.

On the disposable TNGO/Tank/Zin.Zan fragrance stack, call `verifyMemberCheckout(page, filmUrl)` from `member-checkout.mjs` once per width, using a new authenticated member and empty cart for each. Configure only the local film bytes, member identity and the offline Shopify adapter. The check requires the real reviewed timeline, scoped grants, cart and checkout responders. It forwards the first checkout to the service, drops its successful response and clicks Retry. It checks both checkout results and reads the cart before testing key rotation. The latter probe intercepts a separate intentional add before it reaches the service.
