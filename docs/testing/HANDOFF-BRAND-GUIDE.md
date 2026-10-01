# Brand setup guide redesign

Owner feedback: the guide looked like a document dump and the table was unacceptable.

Rebuilt the guide into a visual channel overview, four anchored steps, three prominent required artwork cards with proportional safe-area diagrams, six optional artwork cards in an expandable section, and a concise publication checklist. Removed the table entirely. Exact sizes and template links still come from the shared upload specifications; publication behaviour is unchanged.

One fresh subagent completed optional artwork cards and regression updates. An additional fresh-worker request hit the system thread limit; Central completed the overall layout, CSS, screenshot review, browser checks and integration.

Validation: full `node scripts/cloud-verify.mjs` log reports Site identity, typecheck, lint (0 errors/64 warnings), production build and all 78 test files passed. Browser evidence uses the actual guide and styles, with isolated header/link adapters: 320/390/768/1440px, no overflow, three required and six optional cards, no tables, working section anchors and all nine template files present. Screenshots reviewed at 390/1440px. Evidence: `docs/testing/evidence/BRAND-GUIDE/`.

Existing Site/DB/BUCKET, private content and indexing policy preserved. Deployment receipt is saved separately after successful publication. No database or media changes in this checkpoint.
