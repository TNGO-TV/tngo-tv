# Independent Instructor availability review — 2026-10-08

Reviewed the root integration implementation without editing its source. Both reproduced issues were corrected by the integration owner and independently retested.

- Non-JSON 401/403 responses now display the sign-in action and fixed message. Non-JSON 503 responses display a friendly retry message. Previously all three exposed parser/body fragments, and auth errors omitted sign-in.
- Valid local calendar dates starting at 01:00 after a midnight DST jump now work. Santiago start/end boundary, Cairo and Beirut cases pass. An exhausted final minute and an entirely skipped calendar date reject before a request.

Validation: 29 endpoint/native tests passed; 12 existing mobile/desktop browser journeys passed independently, plus six malformed gateway response observations with recovery; 13 date boundary observations/assertions passed. Normal NY/London spring/fall, Lord Howe half-hour DST, Kathmandu and Chatham offsets remain correct. Actual mobile screenshot retained the Academy palette and showed no horizontal overflow or reservation/pricing controls.

The JSON evidence records full before/after browser observations and exact reviewed source SHA-256 values. Original failing scripts and screenshots remain in the lane's ignored .sites-runtime/tmp/availability-*review*.mjs and .sites-runtime/evidence/availability-independent-* directories.

Scope is actual page/component/endpoint and migrated SQLite with synthetic identity/native records. It does not establish real Clerk/Vinext/RSC navigation, live native-provider execution or reservations. Runtime provider/account/offering composition is intentionally unconfigured. No live service, provider, credential or media was changed.

Evidence: docs/testing/evidence/NEXT15-INSTRUCTOR-AVAILABILITY-INDEPENDENT-REVIEW-20261008.json.
