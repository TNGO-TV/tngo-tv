import { fixtureOutboundLink } from "./helpers/outbound-link.mjs";
import { fixtureRequire } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import test from "node:test";
import { transform } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
async function loadComponent(file, imports, globals = {}) {
  const source = await readFile(new URL("../app/watch/" + file, import.meta.url), "utf8");
  const { code } = await transform(source, { loader: "tsx", jsx: "automatic", format: "cjs" });
  const compiled = { exports: {} };
  compileFunction(code, ["module", "require", ...Object.keys(globals)])(
    compiled,
    fixtureRequire(
      // Stylesheet imports carry no exports; tests/component-styles.test.mjs covers them.
      (name) => imports[name] ?? (name.endsWith(".css") ? {} : require(name)),
      new URL("../app/watch/" + file, import.meta.url).pathname,
    ),
    ...Object.values(globals),
  );
  return compiled.exports;
}

test("film layouts give progress and reactions only to authenticated viewers, including TV playback", async () => {
  const viewer = await loadComponent("film-viewer.tsx", {});
  const overlay = await loadComponent("zinzan-overlay.tsx", {
    "../outbound-link": { OutboundLink: await fixtureOutboundLink() },
    "./zinzan-moment": await loadComponent("zinzan-moment.ts", {}),
  });
  const film = { title: "Film", filmId: "film", path: "/watch/films/film" };
  const progress = "/api/v1/watch/progress?film=film";
  for (const user of [null, { accountUserId: "signed-in" }]) {
    const requests = [],
      redirects = [],
      shares = [],
      effects = [];
    const media = new EventTarget();
    Object.assign(media, {
      currentTime: 4,
      duration: 60,
      paused: true,
      readyState: 4,
      textTracks: new EventTarget(),
      removeAttribute() {},
      load() {},
    });
    const browser = Object.assign(new EventTarget(), {
      matchMedia: () => new EventTarget(),
      location: { origin: "https://tngo.tv", assign: (url) => redirects.push(url) },
    });
    const globals = {
      fetch: async (url, init) => {
        requests.push([url, init.method ?? "GET"]);
        return Response.json({ positionMs: 0 });
      },
      window: browser,
      document: new EventTarget(),
      navigator: { share: (payload) => shares.push(payload.url) },
    };
    const hooks = { ...React, useEffect: (effect) => effects.push(effect) };
    const actions = await loadComponent(
      "film-actions.tsx",
      {
        "./film-viewer": viewer,
        "../ui/tngo-action-icons": {
          HitIcon: () => null,
          MissIcon: () => null,
          FlipIcon: () => null,
          BunkerIcon: () => null,
        },
        react: hooks,
      },
      globals,
    );
    const heartbeat = await loadComponent(
      "../player/use-watch-heartbeat.ts",
      { react: hooks, "../../lib/domain/tngo-player": { HEARTBEAT_SECONDS: 15 } },
      globals,
    );
    const passed = [];
    // TngoPlayer itself is covered by tests/watch-film-player.test.mjs; here its media element
    // is this fixture's, so the real heartbeat hook runs against it.
    function TngoPlayer({ heartbeatEndpoint, mode }) {
      passed.push([mode, heartbeatEndpoint]);
      heartbeat.useWatchHeartbeat(heartbeatEndpoint, media, { resume: true, live: false });
      return null;
    }
    const player = await loadComponent(
      "film-player.tsx",
      {
        "../visitor-navigation": { useOpenJoin: () => null },
        "../../lib/domain/access": { routeAccess: () => "visitor" },
        "./film-viewer": viewer,
        "./zinzan-overlay": overlay,
        "../player/tngo-player": { TngoPlayer },
        react: hooks,
      },
      globals,
    );
    const layout = await loadComponent("films/layout.tsx", {
      "../../customer-auth": { getCustomerUser: async () => user },
      "../film-viewer": viewer,
    });
    let controls;
    function Film() {
      controls = actions.useFilmActions(film);
      return React.createElement(player.FilmPlayer, {
        title: film.title,
        progressEndpoint: progress,
      });
    }
    renderToStaticMarkup(await layout.default({ children: React.createElement(Film) }));
    // The action loader and progress reader run on mount. Exercise the real pause listener too.
    const cleanups = effects.map((effect) => effect());
    assert.deepEqual(passed, [["film", user ? progress : undefined]]);
    media.dispatchEvent(new Event("playing"));
    media.dispatchEvent(new Event("pause"));
    await controls.flip();
    await controls.save("hit", true);
    const endpoint = "/api/v1/watch/film/actions";
    assert.deepEqual(
      requests,
      user
        ? [
            [endpoint, "GET"],
            [progress, "GET"],
            [progress, "PUT"],
            [progress, "PUT"],
            [endpoint, "PUT"],
            [endpoint, "PUT"],
          ]
        : [],
    );
    assert.deepEqual(redirects, user ? [] : ["/sign-in?return_to=%2Fwatch%2Ffilms%2Ffilm"]);
    assert.deepEqual(shares, ["https://tngo.tv/watch/films/film"]);
    for (const cleanup of cleanups) cleanup?.();
  }
});
