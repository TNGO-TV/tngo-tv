# Shared footer hierarchy

The policy navigation inherited the larger site body font, while app help explicitly used 1rem. Both now use the same 13px Arial utility text, muted readable colour, left alignment and compact spacing. Link destinations and app update behaviour are preserved. All links retain 32px minimum hit height and visible keyboard focus.

The guide browser fixture now renders actual global styles, PolicyFooter and AppLifecycle; these were absent from earlier guide checks. Responsive checks pass at 320, 390, 768 and 1440px, including smaller footer text than content, seven links, focus visibility and no horizontal overflow. Screenshots and measured styles are in evidence/FOOTER-HIERARCHY. Header and Next Link remain fixture substitutions; this is local browser evidence.

Research: GOV.UK's footer component groups policy and help navigation consistently (https://design-system.service.gov.uk/components/footer/). WCAG 2.2 target sizing allows compact text with usable hit areas; these links use 32px height, above the 24px minimum (https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum). The 13px typography and muted treatment are our design choice, not a claimed legal requirement.

Required verification passed: node scripts/cloud-verify.mjs (identity, type-check, lint, production build and all 80 test files). Publication receipt is saved alongside browser evidence after release. This is one bounded footer checkpoint; broader backend/provider acceptance remains separate.
