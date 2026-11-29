# Zero-difference Figma checker

Run `npm run build`, then `FIGMA_TOKEN=… npm run figma:check -- --page <route>` using a secret supplied through the environment. Never paste tokens into commands or logs. `--all` checks every page in the map. This integration imports the checker and its tests from `1e7c754f`; it does not import or change GitHub workflows. Results are written to `artifacts/figma-check`. No deployment or runtime settings are changed.

`page-map.json` is the machine-readable companion to PAGE-MAP.md. Every entry needs an owner approval reference and three frames, for example this schema (replace the illustrative IDs with verified approved frames):

```json
{
  "route": "/concrete-local-route",
  "approval": "owner approval reference",
  "frames": [
    { "file": "fileKey", "node": "1:2", "width": 390 },
    { "file": "fileKey", "node": "1:3", "width": 1440 },
    { "file": "fileKey", "node": "1:4", "width": 1920 }
  ]
}
```

The checker exports fresh PNGs at 1× through Figma REST using FIGMA_TOKEN, or loads connected-tool exports as documented below. It records visible nodes relative to the root frame, including the root. Builders must put `data-figma-node="<id>"` on each corresponding element. Missing, duplicate and unknown node IDs fail. Coordinates use document-space CSS pixels. Figma values are rounded to Chromium’s 1/64 px layout grid; browser values must then equal them exactly, with no tolerance. Hidden Figma subtrees are excluded. Figma vector subnodes therefore also need matching DOM/SVG elements.

Chromium uses DPR 1, the frame width and height, reduced motion, and waits for fonts and images. The browser uses the page’s fonts. The checker compares computed text runs with the frame’s family, size, weight, line height, colour, copy and box. Connected references must include typography and node types. The unmodified screenshot is retained. Diagnostic captures replay frame copy inside populated CMS text bindings and isolate text ink and bound image paint. Only letter-edge antialiasing and the painted interior of an identified content slot are exempt. Controls over media, slot boundaries and non-text edges are compared. A dimension mismatch fails. The output contains expected.png, actual.png, diff.png, nodes.json and report.json for each viewport, plus an overall report and server log.

Inside a media slot, the checker preserves the bounds of controls and painted overlays. A frame with verified empty fills, strokes and effects can show the bound media between its children. Connected references should retain its layout mode, opacity and mask flag. In a bound text box over a flat, opaque slot, pixels that exactly match the source backdrop can show the bound image if both image probes confirm its paint. Glyphs and overlapping controls stay protected. Older exports without paint metadata keep the entire overlay protected.

Missing mappings, approval, credentials, exports, fonts, server readiness or failed navigation produce BLOCKED and exit 1. They never produce an approval or fabricated pixel results. A measured difference produces FAILED FIGMA CHECK and exit 1. Only all three widths with zero geometry and pixel differences produce PASS.

Review builder PRs at their exact head commit with the independently built checker. A zero-difference run permits approval only, never merge. For measured differences, comment `FAILED FIGMA CHECK`, attach the workflow artifact link with frame/page and head SHA, close the PR, delete its head branch, and report the page requiring a new builder thread. Do not delete the integration branch or branches shared with another PR. Do not mistake historical lane PRs already incorporated via #94 for new page-builder submissions. A blocked check needs its prerequisite resolved before a visual judgment can be made.

The inventory remains incomplete. Unmapped or unapproved routes produce BLOCKED, never PASS. Current work uses builder branches and milestone review; historical PR administration below is context, not an instruction to delete shared branches.

Fractional Figma node coordinates are rounded to the nearest 1/64 px for comparison. Browser viewport and PNG dimensions use the ceiling of the frame height. This matches the connected export of frame 77:457 (height 8189.279296875, PNG height 8190). Pixel threshold remains zero.

## Connected-tool export fallback

Build the current application first. The checker serves its compiled output locally with disposable D1 state, applies the real migrations, and compares every visible reference node and the full-page PNG. It never deploys. PAGE-MAP still requires an owner approval reference and all three device frames.

With API access:

```sh
npm run figma:check -- --page /
```

Without `FIGMA_TOKEN`, capture the approved frames through the connected Figma tools, then use:

```sh
npm run figma:check -- --page / --references /absolute/path/to/exports
```

For each mapped frame, the export directory contains `<file-key>-<node-id-with-hyphen>.json` and the matching `.png`. The JSON contains `file`, `document`, `provenance: "connected-figma-export"`, `sessionId`, `exportedAt`, `geometrySha256`, and `pngSha256`. `document` uses Figma node IDs, names, absoluteBoundingBox coordinates, visible children and text font requirements. Preserve instance descendant IDs and fractional coordinates. The geometry hash is SHA-256 of `JSON.stringify(document)`; the PNG hash covers its exact bytes. Export the PNG at natural 1× dimensions, without thumbnail scaling. Keep temporary asset URLs out of the saved references.

Export provenance records a connected-tool capture, not a version-pinned API snapshot or owner approval. Both modes retain the same zero-pixel threshold, exact geometry comparison, missing/duplicate node failures, font checks and page-height comparison. A missing reference, corrupt hash or unavailable font blocks acceptance. A captured reference must be refreshed when its Figma frame changes.

On VPS hosts, `TNGO_FIGMA_TMPDIR` selects disposable local database storage and `TNGO_CHROMIUM_PATH` selects an already-installed Chromium executable. These change execution paths only; neither relaxes comparison. Results and diff images are written beneath `artifacts/figma-check`.
