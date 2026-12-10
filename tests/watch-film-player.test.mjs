import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__film_player_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const domain = await load("lib/domain/tngo-player.ts");
const freeViewing = await load("lib/domain/free-viewing.ts");
const access = await load("lib/domain/access.ts", { PAYWALL_ENFORCED: true });
const hooks = {
  useCallback: React.useCallback,
  useEffect: React.useEffect,
  useMemo: React.useMemo,
  useRef: React.useRef,
  useState: React.useState,
  Suspense: React.Suspense,
  lazy: React.lazy,
};
async function loadPlayer(overrides = {}) {
  return load("app/player/tngo-player.tsx", {
    ...sponsorReadsDomain,
    TngoSponsorReads: () => null,
    ...hooks,
    ...domain,
    ...freeViewing,
    runTurnstile: async () => null,
    useWatchHeartbeat: () => {},
    ...overrides,
  });
}
const tngo = await loadPlayer();
async function loadFilmPlayer(openJoin = null, overrides = {}) {
  const player = overrides.TngoPlayer ? overrides : await loadPlayer(overrides);
  return load("app/watch/film-player.tsx", {
    ...hooks,
    useOpenJoin: () => openJoin,
    routeAccess: access.routeAccess,
    TngoPlayer: player.TngoPlayer,
    ZinzanOverlay: () => null,
    FilmViewer: React.createContext(true),
  });
}
const visible = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const JWT = "aaa.bbb.ccc";
const MUX = `https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=${JWT}`;

test("player resolves a signed manifest only from the playback endpoint", async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([url, init]);
    return new Response(JSON.stringify({ kind: "stream_hls", manifestUrl: MUX }), { status: 200 });
  };
  try {
    const signal = new AbortController().signal;
    assert.deepEqual(
      await tngo.resolvePlayerSource("/api/v1/official-channel-media/f/playback", signal),
      { kind: "mux", playbackId: "AbCdEfGhIjKlMn", token: JWT },
    );
    assert.equal(calls[0][0], "/api/v1/official-channel-media/f/playback");
    assert.equal(calls[0][1].cache, "no-store");
    assert.equal(calls[0][1].credentials, "same-origin");
    globalThis.fetch = async () =>
      new Response('{"error":"OFFICIAL_MEDIA_NOT_PLAYABLE"}', { status: 404 });
    await assert.rejects(tngo.resolvePlayerSource("/x", signal), /UNAVAILABLE/);
    globalThis.fetch = async () => new Response(JSON.stringify({ manifestUrl: "/film.mp4" }));
    await assert.rejects(tngo.resolvePlayerSource("/x", signal), /UNAVAILABLE/);
    globalThis.fetch = async () => new Response("{}", { status: 200 });
    await assert.rejects(tngo.resolvePlayerSource("/x", signal), /UNAVAILABLE/);
    await assert.rejects(tngo.resolvePlayerSource(undefined, signal), /MISSING/);
  } finally {
    globalThis.fetch = original;
  }
});

test("only HTTPS HLS manifests become sources; signed Mux manifests become Mux sources", () => {
  assert.deepEqual(domain.tngoPlayerSource(MUX), {
    kind: "mux",
    playbackId: "AbCdEfGhIjKlMn",
    token: JWT,
  });
  assert.equal(domain.tngoPlayerSource("https://stream.mux.com/AbCdEfGhIjKlMn.m3u8"), null);
  assert.equal(domain.tngoPlayerSource("https://stream.mux.com/x.m3u8?token=" + JWT), null);
  assert.equal(domain.tngoPlayerSource("http://stream.mux.com/AbCdEfGhIjKlMn.m3u8"), null);
  assert.equal(domain.tngoPlayerSource("/hardy/carbon-hunter.mp4"), null);
  assert.equal(domain.tngoPlayerSource("https://example.test/a.m3u8.mp4"), null);
  assert.equal(domain.tngoPlayerSource("https://user:pw@example.test/a.m3u8"), null);
  assert.equal(domain.tngoPlayerSource(42), null);
  // Mux is the only video host: no other HLS origin becomes a player source.
  assert.equal(
    domain.tngoPlayerSource("https://customer-x.example.test/v/manifest/video.m3u8?token=" + JWT),
    null,
  );
});

test("modes are strict: private previews and embeds never report watch time", () => {
  assert.deepEqual([...domain.TNGO_PLAYER_MODES], ["film", "live", "embed", "private_preview"]);
  assert.throws(() => domain.tngoPlayerPolicy("minor"), /MODE_INVALID/);
  const film = domain.tngoPlayerPolicy("film");
  assert.equal(film.preset, "video");
  assert.equal(film.heartbeats && film.resume && film.qualityMonitoring && film.productPins, true);
  const live = domain.tngoPlayerPolicy("live");
  assert.equal(live.preset, "live-video");
  assert.equal(live.heartbeats, true);
  assert.equal(live.resume, false);
  const embed = domain.tngoPlayerPolicy("embed");
  assert.equal(embed.heartbeats, false);
  assert.equal(embed.resume, false);
  const preview = domain.tngoPlayerPolicy("private_preview");
  assert.deepEqual(
    [preview.heartbeats, preview.resume, preview.qualityMonitoring, preview.productPins],
    [false, false, false, false],
  );
});

test("idle player renders poster and Play without a source, token or player engine", () => {
  const html = renderToStaticMarkup(
    React.createElement(tngo.TngoPlayer, {
      mode: "film",
      title: "Approved film",
      endpoint: "/api/v1/official-channel-media/f/playback",
      poster: "/poster.webp",
    }),
  );
  assert.equal(visible(html), "Play");
  assert.match(html, /data-phase="idle"/);
  assert.match(html, /data-mode="film"/);
  assert.match(html, /<img src="\/poster.webp"/);
  assert.doesNotMatch(html, /<video| src="[^"]*m3u8|token|Retry/);
});

test("heartbeats follow the mode: only film and live pass the endpoint on", async () => {
  const seen = [];
  const player = await loadPlayer({
    useWatchHeartbeat: (endpoint, _media, options) => seen.push([endpoint, options]),
  });
  for (const mode of ["film", "live", "embed", "private_preview"])
    renderToStaticMarkup(
      React.createElement(player.TngoPlayer, {
        mode,
        title: "Film",
        endpoint: "/playback",
        heartbeatEndpoint: "/api/v1/watch/progress?film=f",
      }),
    );
  assert.deepEqual(
    seen.map(([endpoint]) => endpoint),
    ["/api/v1/watch/progress?film=f", "/api/v1/watch/progress?film=f", undefined, undefined],
  );
  assert.deepEqual(seen[0][1], { resume: true, live: false });
  assert.deepEqual(seen[1][1], { resume: false, live: true });
});

test("Watch keeps details under the player and a gesture-only mount start", async () => {
  const effects = [];
  const film = await loadFilmPlayer(null, {
    useEffect: (effect, deps) => {
      if (deps?.length === 2 && typeof deps[0] === "boolean") effects.push(effect);
    },
  });
  const previousFrame = globalThis.requestAnimationFrame,
    previousCancel = globalThis.cancelAnimationFrame;
  let scheduled = 0,
    cancelled = 0;
  globalThis.requestAnimationFrame = () => {
    scheduled++;
    return 17;
  };
  globalThis.cancelAnimationFrame = (id) => {
    assert.equal(id, 17);
    cancelled++;
  };
  try {
    for (const startOnMount of [false, true]) {
      effects.length = 0;
      const html = renderToStaticMarkup(
        React.createElement(film.FilmPlayer, {
          title: "Approved film",
          endpoint: "/playback",
          details: React.createElement("p", null, "Approved detail"),
          startOnMount,
        }),
      );
      assert.match(visible(html), /Approved detail/);
      assert.match(html, /class="filmPlayer"/);
      assert.equal(effects.length, 1);
      const before = scheduled,
        cleanup = effects[0]();
      assert.equal(
        scheduled,
        before + Number(startOnMount),
        "only a gesture-mounted player schedules playback",
      );
      if (cleanup) cleanup();
    }
    assert.equal(cancelled, 1);
  } finally {
    if (previousFrame) globalThis.requestAnimationFrame = previousFrame;
    else delete globalThis.requestAnimationFrame;
    if (previousCancel) globalThis.cancelAnimationFrame = previousCancel;
    else delete globalThis.cancelAnimationFrame;
  }
});

test("free viewers press Play: the endpoint applies the free rules and refusals carry their code", async () => {
  let start;
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init]);
    return new Response(JSON.stringify({ error: "FREE_DAILY_LIMIT", message: "x" }), {
      status: 403,
    });
  };
  try {
    const signal = new AbortController().signal;
    await assert.rejects(
      tngo.resolvePlayerSource("/x", signal),
      (error) => error instanceof tngo.PlayerRefusal && error.code === "FREE_DAILY_LIMIT",
    );
    await assert.rejects(tngo.resolvePlayerSource("/x", signal, "token"), tngo.PlayerRefusal);
    assert.equal(calls[1][1].headers["cf-turnstile-response"], "token");
    assert.equal(calls[0][1].headers, undefined, "no check token unless the server asked");
    for (const code of freeViewing.FREE_REFUSALS)
      assert.ok(freeViewing.FREE_REFUSAL_MESSAGES[code]);

    // The Watch wrapper no longer intercepts Play for visitors: the server decides.
    const captureStart = {
      useCallback(fn, dependencies) {
        if (fn.constructor.name === "AsyncFunction") start = fn;
        return React.useCallback(fn, dependencies);
      },
    };
    const film = await loadFilmPlayer(
      () => assert.fail("Play must not open the join dialog before asking the server"),
      captureStart,
    );
    const endpoint = "/api/v1/official-channel-media/f/playback";
    const html = renderToStaticMarkup(
      React.createElement(film.FilmPlayer, { title: "Film", endpoint }),
    );
    assert.doesNotMatch(html, /data-member-action/);
    calls.length = 0;
    await start();
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], endpoint);

    // A members-only endpoint still opens the membership prompt without a request.
    let opened = 0;
    const members = await loadFilmPlayer(() => opened++, captureStart);
    renderToStaticMarkup(
      React.createElement(members.FilmPlayer, {
        title: "Film",
        endpoint: "/api/v1/homepage/slots/hero/playback",
      }),
    );
    calls.length = 0;
    await start();
    assert.equal(opened, 1);
    assert.equal(calls.length, 0);
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: "MEMBERSHIP_REQUIRED" }), { status: 403 });
    await assert.rejects(
      tngo.resolvePlayerSource("/x", signal),
      (error) => error instanceof tngo.PlayerRefusal && error.code === "MEMBERS_ONLY",
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("the player is Video.js v10 on Mux with hls.js, themed through the skin's public properties", async () => {
  const [stage, player, css, packageJson] = await Promise.all([
    read("app/player/tngo-player-stage.tsx"),
    read("app/player/tngo-player.tsx"),
    read("app/player/tngo-player.css"),
    read("package.json"),
  ]);
  const deps = JSON.parse(packageJson).dependencies;
  for (const name of ["@videojs/react", "@videojs/mux-video", "@videojs/mux-data"])
    assert.match(deps[name], /^10\.\d+\.\d+$/, name);
  assert.match(stage, /from "@videojs\/react\/media\/mux-video\/hls-js"/);
  assert.doesNotMatch(stage, /mux-video\/spf|hlsjs-video/);
  assert.match(stage, /NeutralVideoSkin/);
  assert.match(stage, /NeutralLiveVideoSkin/);
  // Mux Data is opt-in, cookie-free and only ever reports quality, never a viewer.
  assert.match(stage, /qualityMonitoring && policy\.qualityMonitoring/);
  assert.match(stage, /<MuxData disableCookies/);
  assert.doesNotMatch(stage, /viewer_user_id|metadata=/);
  // The engine loads only after Play.
  assert.match(player, /lazy\(\(\) => import\("\.\/tngo-player-stage"\)\)/);
  assert.doesNotMatch(player, /from "@videojs/);
  assert.match(css, /--media-accent-color: var\(--accent\)/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, "colours come from TNGO's theme variables");
});

test("brand films and Stories use the monitored Watch player, and embeds enable quality reporting", async () => {
  const channel = await read("app/channels/channel-media.tsx");
  assert.match(channel, /import\("\.\.\/watch\/film-player"\)/);
  assert.match(channel, /<FilmPlayer[\s\S]*?endpoint=\{item\.playbackEndpoint\}/);
  for (const file of ["app/watch/film-player.tsx", "app/embed/embed-player.tsx"]) {
    assert.match(await read(file), /<TngoPlayer[\s\S]*?\bqualityMonitoring\b/);
  }
});

test("Watch keeps 16:9 film tiles and the 9:16 official clip viewer, filled without letterboxing", async () => {
  const css = (
    await Promise.all(["app/watch/watch.css", "app/watch/film-player.css"].map(read))
  ).join("\n");
  assert.match(css, /\.wxMedia img \{[^}]*object-fit: cover/);
  assert.match(css, /\.publishedFilm > \.tngoPlayer,[^{]*\{[^}]*--media-object-fit: contain/);
  assert.match(css, /\.wxMedia \{[^}]*aspect-ratio: 16 \/ 9/);
  assert.doesNotMatch(css, /aspect-ratio: 4 \/ 5/, "Flares are never drawn in Watch");
  assert.match(css, /scroll-snap-type: x mandatory/);
  assert.match(css, /\.filmPlayerSpinner/);
  assert.match(css, /@keyframes wxSpin/);
});

test("D-pad focus moves to the nearest element in the pressed direction", async () => {
  const focus = await load("app/watch/tv-focus.tsx", { useEffect: React.useEffect });
  const box = (left, top, w = 100, h = 60) => ({ left, top, right: left + w, bottom: top + h });
  const from = box(0, 0);
  const items = [
    { box: box(120, 0), item: "right" },
    { box: box(240, 0), item: "far-right" },
    { box: box(0, 100), item: "down" },
    { box: box(130, 300), item: "down-right" },
  ];
  assert.equal(focus.nextFocusTarget(from, items, "right"), "right");
  assert.equal(focus.nextFocusTarget(from, items, "down"), "down");
  assert.equal(focus.nextFocusTarget(from, items, "left"), null);
  assert.equal(focus.nextFocusTarget(from, items, "up"), null);
});
