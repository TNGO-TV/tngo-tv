import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "../helpers/studios-fixture.mjs";

test("Appearance reads public media only for a published profile and retains draft selections", async () => {
  for (const published of [null, false, true]) {
    const draft = {
      description: "Fixture",
      officialContactUrl: "",
      recipients: [],
      userExperienceVideoIds: ["saved-selection"],
    };
    const profile =
      published === null ? null : { version: 1, status: "draft", published, draft, artwork: [] };
    const effects = [],
      requests = [];
    let index = 0;
    const { default: Component } = await load("app/brand-studio/brand-public-profile.tsx", {
      React,
      CHANNEL_ARTWORK_SPECS: [],
      ChannelIdentityReviewPanel: () => null,
      useState(initial) {
        const value = index === 0 ? profile : index === 1 ? draft : initial;
        index++;
        return [value, () => {}];
      },
      useEffect(effect) {
        effects.push(effect);
      },
      fetch: async (url) => {
        requests.push(url);
        return Response.json({ items: [] });
      },
    });
    const html = renderToStaticMarkup(
      Component({ channelSlug: "fixture-brand", isOwner: true, canEdit: true }),
    );
    assert.equal(effects.length, 2);
    const close = effects[1]();
    await new Promise(setImmediate);
    assert.deepEqual(requests, published ? ["/api/v1/channels/fixture-brand/official-media"] : []);
    assert.deepEqual(draft.userExperienceVideoIds, ["saved-selection"]);
    if (published === false)
      assert.match(html, /Released customer videos will be available after this public profile is/);
    close?.();
  }
});
