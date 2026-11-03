Read-only independent review: 01a1a2dc-5354-7792-939a-d9334fa10d2f
Owner subsequently reaffirmed approval for conforming Academy/H5P frames in docs/handoff/decisions.md. Approval does not waive the conformance findings below. Theme-context reconciliation was requested separately; do not treat that concern as an instruction to redesign approved Studio frames.

**Full-suite evidence verified. Design conformance has two findings.** No source/Figma edits, builds or tests performed.

The saved [verification](/home/ammosync/tngo-review-20261027/docs/testing/evidence/HOME-H5P-RELEASE-BINDING-20261103/verification.json) and compressed log agree: `87c193bd` passed type-check, production build and **1,855 tests**, with zero failures/skips/TODOs. Lint: zero errors, 109 warnings. The decompressed log’s SHA-256 matches the recorded hash.

Connected Figma inspection covered all eight frames, including screenshots:

| References | Structural result |
|---|---|
| Interactive: `270:1742`, `270:2060` | Foundation instances/styles conform; two unbound fills |
| Slides: `275:1928`, `275:2674`, `275:3381` | Foundation instances, bindings and styles conform |
| Quiz: `275:2301`, `275:3028`, `275:3737` | Foundation instances, bindings and styles conform |

**Exact findings:**

- **[P2] Unbound hotspot colors:** [270:1823](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=270-1823) and [270:2141](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=270-2141) use literal RGB `(0.77, 0.85, 0.13)` at 30% opacity. Their strokes already bind to `accent` (`VariableID:5:3`). Bind the fills to that variable while retaining opacity.
- **Theme conflict across all eight roots:** each explicitly selects `TNGO colour → Dark` (`5:0`). The governing Academy instruction specifies Light. Record this conflict against the subsequent owner approval before changing approved designs; approval alone does not establish conformity to the earlier Light requirement.

Evidence of conformance:

- **275/275 instances** resolve beneath Foundation `60:2`; all report scale factor **1**.
- Phone/Desktop/TV headers use the corresponding native Foundation components at their original dimensions. Phone bottom bars also match.
- **690 text nodes** use Plus Jakarta Sans and six `TNGO/*` styles, with no detected typography overrides.
- All other inspected visible solid fills/strokes bind to the `TNGO colour` collection.
- Inspected video/slide placeholders preserve 16:9 dimensions and labels. No Stories or H5P text marks were found.

Limitations: eight references do not prove complete editor-state coverage. Interactive desktop remains represented by existing master `138:4347`, outside this eight-frame audit. This review establishes neither application pixel matching nor working authoring/learning journeys. **Visual acceptance and phases A/B/C remain open.**
