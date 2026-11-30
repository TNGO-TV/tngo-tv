import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { analyseComponentStyles } from "./support/component-styles.mjs";

// Styles travel with components: for every page, a class written in any module the page reaches
// must be defined by a stylesheet the page loads, whenever some loaded stylesheet in app/
// defines it. Exceptions below are cases where the module is reached but those classes never
// render on that page; each names its reason.
const root = fileURLToPath(new URL("../", import.meta.url));

const EXCEPTIONS = [
  {
    module: "account/account-panel.tsx",
    classes: [
      "accountLoading",
      "accountDetails",
      "accountIdentity",
      "accountAvatar",
      "accountEyebrow",
      "accountDestinations",
      "accountAccess",
      "accountSecondary",
      "accountChoices",
      "accountSecurity",
      "accountNotice",
      "accountSignOut",
    ],
    reason:
      "SignedInAccount renders only on account pages through AccountScreen, which imports " +
      "account.css. Every other page reaches this file for CustomerSession, AccountNavigation " +
      "and the sign-in and sign-up forms, which render none of these classes.",
  },
  {
    module: "account/newsletter-preferences.tsx",
    classes: ["accountSecondary", "accountPrimary"],
    reason: "Rendered only inside SignedInAccount (see account/account-panel.tsx above).",
  },
  {
    module: "manufacturers/brand-flares.tsx",
    classes: ["flareBoard", "flareGrid", "flareCard", "flareActions"],
    pages: [
      "brands/[slug]/library/page.tsx",
      "brands/[slug]/page.tsx",
      "businesses/[slug]/page.tsx",
    ],
    reason:
      "Already so on the live site: Brands and Businesses render the Flare row without " +
      "creator-films.css or channel-page.css. Loading them would change pages matched to their " +
      "frames, so it is left to the Brands work.",
  },
  {
    module: "manufacturers/official-media-library.tsx",
    classes: ["officialMediaVisual", "officialVideoCategory", "officialLibraryArchiveLink"],
    pages: ["brands/[slug]/library/page.tsx"],
    reason:
      "Already so on the live site: the Brands library renders without " +
      "brand-channel-masthead.css. Loading it would change a page matched to its frames, so it " +
      "is left to the Brands work.",
  },
];

test("each page loads the stylesheets for the classes its modules render", () => {
  const { findings } = analyseComponentStyles(root);
  const used = new Set();
  const failures = findings.filter((finding) => {
    const exception = EXCEPTIONS.find(
      (entry) =>
        entry.module === finding.module &&
        entry.classes.includes(finding.className) &&
        (!entry.pages || entry.pages.includes(finding.page)),
    );
    if (exception) used.add(exception);
    return !exception;
  });
  assert.deepEqual(
    failures.map((f) => `${f.page}: ${f.module} renders .${f.className} (${f.sheets.join(", ")})`),
    [],
  );
  // An exception nothing needs any more must be removed.
  assert.deepEqual(
    EXCEPTIONS.filter((entry) => !used.has(entry)).map((entry) => entry.module),
    [],
  );
});
