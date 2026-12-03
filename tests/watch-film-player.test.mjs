import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
const hooks = {
  useOpenJoin: () => null,
  useCallback: React.useCallback,
  useEffect: React.useEffect,
  useRef: React.useRef,
  useState: React.useState,
};
const player = await load("app/watch/film-player.tsx", hooks);
const focus = await load("app/watch/tv-focus.tsx", { useEffect: React.useEffect });
const visible = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

test("player resolves a signed manifest only from the playback endpoint", async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([url, init]);
    return new Response(
      JSON.stringify({
        kind: "stream_hls",
        manifestUrl: "https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=t",
      }),
      { status: 200 },
    );
  };
  try {
    const signal = new AbortController().signal;
    assert.equal(
      await player.resolveFilmSource("/api/v1/official-channel-media/f/playback", signal),
      "https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=t",
    );
    assert.equal(calls[0][0], "/api/v1/official-channel-media/f/playback");
    assert.equal(calls[0][1].cache, "no-store");
    globalThis.fetch = async () =>
      new Response('{"error":"OFFICIAL_MEDIA_NOT_PLAYABLE"}', { status: 404 });
    await assert.rejects(player.resolveFilmSource("/x", signal), /UNAVAILABLE/);
    globalThis.fetch = async () => new Response(JSON.stringify({ manifestUrl: "/film.mp4" }));
    await assert.rejects(player.resolveFilmSource("/x", signal), /UNAVAILABLE/);
    globalThis.fetch = async () => new Response("{}", { status: 200 });
    await assert.rejects(player.resolveFilmSource("/x", signal), /UNAVAILABLE/);
    await assert.rejects(player.resolveFilmSource(undefined, signal), /MISSING/);
  } finally {
    globalThis.fetch = original;
  }
});

test("HLS detection picks hls.js/native HLS for manifests and plain playback for MP4", () => {
  assert.equal(player.isHlsSource("https://stream.mux.com/AbCdEfGhIjKlMn.m3u8?token=x"), true);
  assert.equal(player.isHlsSource("/hardy/carbon-hunter.mp4"), false);
  assert.equal(player.isHlsSource("https://example.test/a.m3u8.mp4"), false);
});

test("idle player renders poster and Play without public size labels or a source", () => {
  const html = renderToStaticMarkup(
    React.createElement(player.FilmPlayer, {
      title: "Approved film",
      endpoint: "/api/v1/official-channel-media/f/playback",
      poster: "/poster.webp",
    }),
  );
  assert.equal(visible(html), "▶ VIDEO Play");
  assert.match(html, /data-phase="idle"/);
  assert.match(html, /poster="\/poster.webp"/);
  assert.match(html, /preload="none"/);
  assert.match(html, /filmPlayerBadge/);
  assert.doesNotMatch(html, /filmPlayerPlaceSize|16:9 · 1920×1080/);
  assert.doesNotMatch(html, / src=|m3u8|token|Loading|Retry/);
  const withCaptions = renderToStaticMarkup(
    React.createElement(player.FilmPlayer, {
      title: "Approved film",
      endpoint: "/api/v1/official-channel-media/f/playback",
      captionsEndpoint: "/a.vtt",
    }),
  );
  assert.match(withCaptions, /<track kind="captions" src="\/a.vtt"/);
});

test("media fills tile shape (no letterbox) and phone rails snap to complete tiles", async () => {
  // The player's own rules live in film-player.css, imported by film-player.tsx.
  const css = (
    await Promise.all(
      ["../app/watch/watch.css", "../app/watch/film-player.css"].map((file) =>
        readFile(new URL(file, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
  assert.match(css, /\.filmPlayerVideo \{[^}]*object-fit: cover/);
  assert.match(css, /\.wxMedia img \{[^}]*object-fit: cover/);
  // Figma App masters Watch Phone 390 82:13256 — Title 18, maxLines 1 ending truncate.
  assert.match(css, /-webkit-line-clamp: 1/);
  assert.match(css, /\.wxTitle \{[^}]*text-overflow: ellipsis/);
  for (const ratio of ["16 / 9", "9 / 16", "4 / 5"])
    assert.ok(css.includes(`aspect-ratio: ${ratio}`));
  assert.match(css, /grid-auto-columns: 100%/);
  assert.match(css, /scroll-snap-stop: always/);
  assert.match(css, /--gutter: 20px/);
  assert.match(css, /--ring: 4px/);
  assert.match(css, /\.wxBadge-video/);
  assert.match(css, /\.wxBadge-image/);
  assert.match(css, /\.wxPlaceSize/);
  assert.match(css, /\.filmPlayerPlaceSize/);
  assert.doesNotMatch(css, /wxBars/);
  // Phone 390 Player 82:13668 — Flip/Hit/Miss/Bunker full-width 46; Captions 115 / Full screen 126.
  assert.match(css, /@media \(max-width: 767px\)[\s\S]*\.wxActions button \{[^}]*height: 46px/);
  assert.match(
    css,
    /@media \(max-width: 767px\)[\s\S]*\.wxExternalControls button:nth-child\(2\) \{[^}]*width: 115px/,
  );
  assert.match(
    css,
    /@media \(max-width: 767px\)[\s\S]*\.wxExternalControls button:nth-child\(3\) \{[^}]*width: 126px/,
  );
  assert.match(css, /@media \(max-width: 767px\)[\s\S]*padding-bottom: 76px/);
});

test("player source wires keyboard/remote controls, Retry-only errors and no visible status copy", async () => {
  const source = await readFile(new URL("../app/watch/film-player.tsx", import.meta.url), "utf8");
  for (const key of ['"Enter"', '" "', '"ArrowRight"', '"ArrowLeft"', '"Escape"', '"GoBack"'])
    assert.ok(source.includes(key), key);
  assert.match(source, /canPlayType\("application\/vnd\.apple\.mpegurl"\)/);
  assert.match(source, /import\("hls\.js"\)/);
  assert.match(source, /className="filmPlayerRetry"[^>]*>\s*Retry\s*<\/button>/);
  assert.doesNotMatch(source, /temporarily unavailable|Preparing|Loading…|Reload video/);
});

test("D-pad focus moves to the nearest element in the pressed direction", () => {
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

test('native HLS is used on Safari/Apple mobile; Chromium and others use hls.js even when they answer "maybe"', () => {
  const yes = { canPlayType: () => "maybe" },
    no = { canPlayType: () => "" };
  const chrome =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
  const safari =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  const iphone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.equal(player.prefersNativeHls(yes, chrome), false);
  assert.equal(player.prefersNativeHls(yes, safari), true);
  assert.equal(player.prefersNativeHls(yes, iphone), true);
  assert.equal(player.prefersNativeHls(no, safari), false);
});

test("shared player retains Watch details/lower controls and Brands gesture-only mount start", async () => {
  const effects = [];
  const combined = await load("app/watch/film-player.tsx", {
    ...hooks,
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
        React.createElement(combined.FilmPlayer, {
          title: "Approved film",
          endpoint: "/playback",
          details: React.createElement("p", null, "Approved detail"),
          controlsBelow: true,
          startOnMount,
        }),
      );
      assert.match(visible(html), /Approved detail/);
      assert.match(html, /class="wxExternalControls"/);
      assert.doesNotMatch(html, /class="filmPlayerIdle"/);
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

test("visitor play controls and automatic start open the context prompt without a playback request", async () => {
  let opened = 0;
  let start;
  let toggle;
  const { FilmPlayer } = await load("app/watch/film-player.tsx", {
    ...hooks,
    useOpenJoin: () => () => {
      opened++;
    },
    useCallback(fn, dependencies) {
      if (fn.constructor.name === "AsyncFunction") start = fn;
      return React.useCallback(fn, dependencies);
    },
    React: {
      ...React,
      createElement(type, props, ...children) {
        if (type === "button" && props?.["data-member-action"] === "play") toggle = props.onClick;
        return React.createElement(type, props, ...children);
      },
    },
  });
  renderToStaticMarkup(React.createElement(FilmPlayer, { title: "Film", endpoint: "/unused" }));
  assert.equal(typeof toggle, "function");
  assert.equal(typeof start, "function");
  toggle();
  await start();
  assert.equal(opened, 2);
});

test("comparison arm renders the approved idle poster and defers media until authorized Play", () => {
  const shared = { title: "Approved Film", poster: "/poster.webp", endpoint: "/film/playback" };
  const render = (comparison) =>
    renderToStaticMarkup(React.createElement(player.FilmPlayer, { ...shared, comparison }));
  assert.equal(render(true), render(false));
  assert.doesNotMatch(render(true), /m3u8|videojs|<video[^>]+src=/);
});
