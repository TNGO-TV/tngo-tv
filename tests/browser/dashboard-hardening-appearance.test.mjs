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
      requests = [],
      state = [];
    let index = 0;
    const { default: Component } = await load("app/brand-studio/brand-public-profile.tsx", {
      React,
      CHANNEL_ARTWORK_SPECS: [],
      ChannelIdentityReviewPanel: () => null,
      useState(initial) {
        const slot = index++;
        state[slot] = slot === 0 ? profile : slot === 1 ? draft : initial;
        return [
          state[slot],
          (next) => {
            state[slot] = typeof next === "function" ? next(state[slot]) : next;
          },
        ];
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
    assert.deepEqual(state[1].userExperienceVideoIds, ["saved-selection"]);
    if (published === false)
      assert.match(html, /Released customer videos will be available after this public profile is/);
    close?.();
  }
});
