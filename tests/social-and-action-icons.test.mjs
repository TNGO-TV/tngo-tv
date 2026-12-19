import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

test("TNGO action icons define Hit, Miss, Flip, and Bunker and wire into Watch and Social", () => {
  const icons = read("app/ui/tngo-action-icons.tsx");
  for (const kind of ["hit:", "miss:", "flip:", "bunker:"]) {
    assert.ok(icons.includes(kind), `Missing ${kind} in tngo-action-icons.tsx`);
  }

  const filmActions = read("app/watch/film-actions.tsx");
  for (const kind of ['kind="hit"', 'kind="miss"', 'kind="flip"', 'kind="bunker"']) {
    assert.ok(filmActions.includes(kind), `Watch FilmActions missing ${kind}`);
  }

  const socialChrome = read("app/social/social-chrome.tsx");
  assert.ok(socialChrome.includes("TNGO_ACTION_PATHS.hit"));
  assert.ok(socialChrome.includes("TNGO_ACTION_PATHS.miss"));
  assert.ok(socialChrome.includes("TNGO_ACTION_PATHS.flip"));
  assert.ok(socialChrome.includes("TNGO_ACTION_PATHS.bunker"));
});

test("Social BrandFlareCard opens an in-Social modal and SideRail explains unavailable private messaging", () => {
  const socialUi = read("app/social/social-ui.tsx");
  assert.ok(socialUi.includes("sx-brandFlareTrigger"));
  assert.ok(socialUi.includes("sx-brandModalBody"));

  const socialPages = read("app/social/social-pages.tsx");
  assert.ok(socialPages.includes("LiveChatPanel"));
  assert.ok(!socialPages.includes('useSocialData("messages")'));
  assert.ok(socialPages.includes("About private messaging"));
  assert.ok(socialPages.includes('href="/social/messages"'));
  assert.ok(socialPages.includes("Unavailable while end-to-end encryption"));

  const socialApp = read("app/social/social-app.tsx");
  assert.ok(!socialApp.includes("<SocialPage me={me} rail={false}>\n            <CommentsScreen"));
});
