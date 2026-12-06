# Homepage desktop phone-hero hide (Figma desktop 16:9)

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Tip base: `de6cf980`. Same class of bug as #56 inverted.

Root cause: base `.edPhoneHero { display:none }` loses to later `.edPlacecard { display:grid }`
(same 0,1,0 specificity, later wins). Both kids layout → `section.edHomeHero` ≈1620 at 1440
(810+810). Phone `@media (max-width:700)` already raised selectors in #56.

Fix: `.edHomeHero > .edPhoneHero { display:none }` (0,2,0).

## Local Playwright fixture (exact viewports)

| Viewport | Before | After |
| --- | --- | --- |
| 1440×900 | hero.h=1620 FAIL (phone+desktop both 810) | hero.h=810 PASS, phone display:none |
| 390×844 | n/a (already PASS on tip) | hero.h=693 PASS, desktop display:none |
| 1280×800 | — | hero.h=720 PASS |
| 1920×1080 | — | hero.h=1080 PASS |

Evidence also mirrored at `/workspace/grok-48h/evidence/tngo-desktop-hero-fix-2026-10-25/`.
