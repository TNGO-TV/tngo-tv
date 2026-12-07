import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Execute the production player and resume adapter with a media-element DOM
// double standing in for the one TngoPlayer hands over. This checks event and
// lifecycle behavior without a browser or provider.
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const file = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(file))
    .join("\n");
  const key = `__course_video_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

const h = (type, props, ...children) => ({ type, props: { ...props, children } });
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node !== "object") return [node];
  return [node, ...walk(node.props.children)];
}
const textOf = (tree) =>
  walk(tree)
    .filter((value) => typeof value === "string")
    .join(" ");
const find = (tree, type, predicate = () => true) =>
  walk(tree).find((node) => node?.type === type && predicate(node));
const playbackEndpoint = "/api/academy/learner/courses/course/lessons/lesson/playback";
const resumeEndpoint = "/api/academy/learner/courses/course/lessons/lesson/resume";
const resumeScope = "a".repeat(64);
const saved = (positionMs = 32000, mediaRevision = "revision-1", version = 2) => ({
  resume: { resumeScope, positionMs, mediaRevision, version, updatedAt: null },
});

function eventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) {
      listeners.get(name)?.delete(callback);
    },
    dispatch(name) {
      for (const callback of listeners.get(name) ?? []) callback();
    },
  };
}

async function harness(initial = {}) {
  const state = [],
    effects = [],
    pendingEffects = [],
    requests = [],
    timers = new Map();
  const document = { ...eventTarget(), visibilityState: "visible" };
  let cursor = 0,
    timerId = 0,
    now = 0,
    tree,
    closed = false,
    readyCount = 0;
  let props = {
    endpoint: playbackEndpoint,
    resumeEndpoint,
    title: "Lesson",
    onReady: () => {
      readyCount++;
    },
    ...initial,
  };
  const element = {
    ...eventTarget(),
    src: "",
    muted: false,
    playbackRate: 1,
    currentTime: 0,
    duration: 120,
    paused: true,
    playCalls: 0,
    loadCalls: 0,
    canPlayType: () => "probably",
    removeAttribute(name) {
      if (name === "src") this.src = "";
    },
    load() {
      this.loadCalls++;
      this.currentTime = 0;
      this.paused = true;
    },
    async play() {
      this.playCalls++;
      this.paused = false;
    },
    pause() {
      this.paused = true;
    },
  };
  const useState = (initialValue) => {
    const index = cursor++;
    if (!(index in state))
      state[index] = typeof initialValue === "function" ? initialValue() : initialValue;
    return [
      state[index],
      (value) => {
        state[index] = typeof value === "function" ? value(state[index]) : value;
      },
    ];
  };
  const useRef = (initialValue) => {
    const index = cursor++;
    if (!(index in state)) state[index] = { current: initialValue };
    return state[index];
  };
  const useEffect = (effect, deps) => {
    const index = cursor++;
    const previous = effects[index];
    if (!previous || !deps || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
      pendingEffects.push(() => {
        previous?.cleanup?.();
        effects[index] = { deps, cleanup: effect() };
      });
    }
  };
  const window = {
    ...eventTarget(),
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  // Deliberately permit a response after abort, to test the component's own
  // stale-response guards instead of relying on fetch to hide lifecycle races.
  const fetch = (url, options = {}) =>
    new Promise((resolve, reject) =>
      requests.push({ url, options, resolve, reject, answered: false }),
    );
  const { createAcademyResume } = await load("lib/client/academy-resume.ts", {
    fetch,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
  });
  // TngoPlayer mounts a media element for each manifest and hands it over through onMedia;
  // it hands over null when it unmounts, and the element is torn down.
  const TngoPlayer = () => null;
  let player = null;
  const unmountPlayer = () => {
    if (!player) return;
    player.onMedia(null);
    player = null;
    element.removeAttribute("src");
    element.load();
  };
  const { CourseVideo } = await load("app/academy/course-video.tsx", {
    h,
    useState,
    useRef,
    useEffect,
    useCallback: (callback) => callback,
    TngoPlayer,
    createAcademyResume,
    fetch,
    AbortController,
    document,
    window,
    Date: { now: () => now },
  });
  function render() {
    if (closed) return tree;
    cursor = 0;
    tree = CourseVideo(props);
    const mounted = find(tree, TngoPlayer);
    const key = mounted && `${mounted.props.key ?? ""}:${mounted.props.manifestUrl}`;
    if (player && player.key !== key) unmountPlayer();
    if (mounted && !player) {
      player = { key, onMedia: mounted.props.onMedia };
      element.src = mounted.props.manifestUrl;
      mounted.props.onMedia(element);
    }
    pendingEffects.splice(0).forEach((run) => run());
    return tree;
  }
  const flush = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    return render();
  };
  const pending = (url, method = "GET") => {
    const request = requests.find(
      (item) => !item.answered && item.url === url && (item.options.method ?? "GET") === method,
    );
    assert.ok(request, `Missing pending ${method} ${url}`);
    return request;
  };
  async function response(request, payload, status = 200) {
    request.answered = true;
    request.resolve({ ok: status >= 200 && status < 300, status, json: async () => payload });
    return flush();
  }
  return {
    render,
    flush,
    element,
    requests,
    document,
    window,
    timers,
    pending,
    response,
    get tree() {
      return tree;
    },
    get readyCount() {
      return readyCount;
    },
    get writes() {
      return requests.filter((request) => request.options.method === "PUT");
    },
    setProps(value) {
      props = { ...props, ...value };
      return render();
    },
    setTime(value) {
      now = value;
    },
    event(name) {
      if (name === "onError") find(tree, TngoPlayer).props.onPhaseChange("error");
      else element.dispatch(name.slice(2).toLowerCase());
      return render();
    },
    click(label) {
      const button = find(tree, "button", (node) => textOf(node) === label);
      assert.ok(button, `Missing button ${label}`);
      button.props.onClick();
      return render();
    },
    press(label) {
      const button = find(tree, "button", (node) => node.props["aria-label"] === label);
      assert.ok(button, `Missing button labelled ${label}`);
      button.props.onClick();
      return render();
    },
    async fail(request) {
      request.answered = true;
      request.reject(new Error("offline"));
      return flush();
    },
    async start(position = 32000, revision = "revision-1") {
      render();
      await response(pending(props.endpoint), {
        manifestUrl: "/test/lesson.m3u8",
        mediaRevision: revision,
      });
      await response(pending(props.resumeEndpoint), saved(position, revision));
    },
    async acknowledge(request) {
      const body = JSON.parse(request.options.body);
      await response(request, saved(body.positionMs, body.mediaRevision, body.expectedVersion + 1));
      return body;
    },
    close() {
      if (!closed) {
        unmountPlayer();
        effects.forEach((effect) => effect.cleanup?.());
        closed = true;
      }
    },
  };
}

test("saved progress is applied only after metadata, is clamped to duration, and does not mark completion", async () => {
  const ui = await harness();
  try {
    await ui.start(150000);
    assert.equal(ui.element.src, "/test/lesson.m3u8");
    assert.equal(ui.element.currentTime, 0);
    ui.event("onPause");
    ui.event("onSeeked");
    assert.equal(
      ui.writes.length,
      0,
      "no writes before metadata establishes the restored position",
    );
    ui.event("onLoadedMetadata");
    assert.equal(ui.element.currentTime, 120);
    assert.equal(ui.readyCount, 0);
    ui.event("onLoadedData");
    assert.equal(ui.readyCount, 1);
    assert.equal(
      ui.writes.length,
      0,
      "restoring position alone does not write or complete a lesson",
    );
  } finally {
    ui.close();
  }
});

test("pause and seek save immediately while time updates save at most every fifteen seconds", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 35;
    ui.setTime(14999);
    ui.event("onTimeUpdate");
    assert.equal(ui.writes.length, 0);
    ui.setTime(15000);
    ui.event("onTimeUpdate");
    assert.equal((await ui.acknowledge(ui.writes[0])).positionMs, 35000);
    ui.element.currentTime = 40;
    ui.setTime(16000);
    ui.event("onPause");
    assert.equal((await ui.acknowledge(ui.writes[1])).positionMs, 40000);
    ui.element.currentTime = 10;
    ui.setTime(16100);
    ui.event("onSeeked");
    assert.equal((await ui.acknowledge(ui.writes[2])).positionMs, 10000);
    ui.element.currentTime = 20;
    ui.setTime(31099);
    ui.event("onTimeUpdate");
    assert.equal(ui.writes.length, 3);
    ui.setTime(31100);
    ui.event("onTimeUpdate");
    assert.equal((await ui.acknowledge(ui.writes[3])).positionMs, 20000);
    assert.ok(
      ui.writes.every((request) => request.url === resumeEndpoint && request.options.keepalive),
    );
    assert.ok(ui.writes.every((request) => !("completed" in JSON.parse(request.options.body))));
  } finally {
    ui.close();
  }
});

test("reloading the same media revision preserves the local position and resumes interrupted playback", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 48;
    ui.element.paused = false;
    ui.event("onError");
    ui.click("Reload video");
    assert.equal((await ui.acknowledge(ui.writes[0])).positionMs, 48000);
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/refreshed.m3u8",
      mediaRevision: "revision-1",
    });
    await ui.response(ui.pending(resumeEndpoint), saved(32000));
    ui.event("onLoadedMetadata");
    assert.equal(
      ui.element.currentTime,
      48,
      "stale server position must not rewind a playback retry",
    );
    ui.event("onLoadedData");
    assert.equal(ui.element.playCalls, 1);
    assert.equal(ui.element.src, "/test/refreshed.m3u8");
    assert.doesNotMatch(textOf(ui.tree), /Playback was interrupted|Preparing your video/);
  } finally {
    ui.close();
  }
});

test("a replaced media revision discards the old retry position and playing state", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 48;
    ui.element.paused = false;
    ui.event("onError");
    ui.click("Reload video");
    await ui.acknowledge(ui.writes[0]);
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/replacement.m3u8",
      mediaRevision: "revision-2",
    });
    await ui.response(ui.pending(resumeEndpoint), saved(0, "revision-2", 0));
    ui.event("onLoadedMetadata");
    ui.event("onLoadedData");
    assert.equal(ui.element.currentTime, 0);
    assert.equal(ui.element.playCalls, 0);
    ui.element.currentTime = 5;
    ui.event("onPause");
    assert.deepEqual(await ui.acknowledge(ui.writes[1]), {
      resumeScope,
      mediaRevision: "revision-2",
      positionMs: 5000,
      expectedVersion: 0,
    });
  } finally {
    ui.close();
  }
});

test("a conflict reconnect adopts the server position without overwriting the other session", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 48;
    ui.event("onPause");
    await ui.response(ui.writes[0], { message: "Another session saved progress" }, 409);
    assert.match(textOf(ui.tree), /Your saved place changed in another session/);
    ui.element.currentTime = 55;
    ui.click("Reconnect saved progress");
    assert.equal(ui.writes.length, 1, "cleanup cannot overwrite a conflicted session");
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/refreshed.m3u8",
      mediaRevision: "revision-1",
    });
    await ui.response(ui.pending(resumeEndpoint), saved(80000, "revision-1", 4));
    ui.event("onLoadedMetadata");
    assert.equal(
      ui.element.currentTime,
      80,
      "explicit reconnection accepts the authoritative saved position",
    );
    assert.equal(ui.writes.length, 1, "reconnecting does not reapply stale local progress");
    ui.element.currentTime = 81;
    ui.event("onPause");
    assert.deepEqual(await ui.acknowledge(ui.writes[1]), {
      resumeScope,
      mediaRevision: "revision-1",
      positionMs: 81000,
      expectedVersion: 4,
    });
  } finally {
    ui.close();
  }
});

test("a reload waits for its previous write and drops queued writes from the retired player", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 40;
    ui.event("onPause");
    const writing = ui.writes[0];
    ui.element.currentTime = 50;
    ui.event("onSeeked");
    ui.element.currentTime = 52;
    ui.event("onError");
    ui.click("Reload video");
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/refreshed.m3u8",
      mediaRevision: "revision-1",
    });
    assert.equal(
      ui.requests.filter((request) => request.url === resumeEndpoint && !request.options.method)
        .length,
      1,
      "replacement resume read waits for the in-flight save",
    );
    await ui.acknowledge(writing);
    assert.equal(ui.writes.length, 1, "the retired player cannot send its queued position");
    await ui.response(ui.pending(resumeEndpoint), saved(40000, "revision-1", 3));
    ui.event("onLoadedMetadata");
    assert.equal(ui.element.currentTime, 52);
    ui.element.currentTime = 53;
    ui.event("onPause");
    assert.deepEqual(await ui.acknowledge(ui.writes[1]), {
      resumeScope,
      mediaRevision: "revision-1",
      positionMs: 53000,
      expectedVersion: 3,
    });
  } finally {
    ui.close();
  }
});

test("canceling a reload preserves the prior writer barrier until its in-flight save settles", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 40;
    ui.event("onPause");
    const writing = ui.writes[0];
    ui.event("onError");
    ui.click("Reload video");
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/refreshed.m3u8",
      mediaRevision: "revision-1",
    });
    const nextPlayback = "/test/next-playback",
      nextResume = "/test/next-resume";
    ui.setProps({ endpoint: nextPlayback, resumeEndpoint: nextResume });
    await ui.response(ui.pending(nextPlayback), {
      manifestUrl: "/test/next.m3u8",
      mediaRevision: "next",
    });
    assert.equal(
      ui.requests.some((request) => request.url === nextResume),
      false,
      "canceling an intermediate player must not clear the retiring write barrier",
    );
    await ui.acknowledge(writing);
    await ui.response(ui.pending(nextResume), saved(7000, "next", 1));
    ui.event("onLoadedMetadata");
    assert.equal(ui.element.currentTime, 7);
    assert.equal(ui.element.src, "/test/next.m3u8");
    assert.equal(ui.writes.length, 1);
  } finally {
    ui.close();
  }
});

test("cleanup aborts stale playback and resume loads so a previous lesson cannot replace the current session", async () => {
  const ui = await harness();
  try {
    ui.render();
    const stalePlayback = ui.pending(playbackEndpoint);
    const nextPlayback = "/test/next-playback",
      nextResume = "/test/next-resume";
    ui.setProps({ endpoint: nextPlayback, resumeEndpoint: nextResume });
    assert.equal(stalePlayback.options.signal.aborted, true);
    await ui.response(stalePlayback, { manifestUrl: "/test/stale.m3u8", mediaRevision: "stale" });
    assert.ok(!ui.requests.some((request) => request.url === resumeEndpoint));
    await ui.response(ui.pending(nextPlayback), {
      manifestUrl: "/test/next.m3u8",
      mediaRevision: "next",
    });
    const staleResume = ui.pending(nextResume);
    const currentPlayback = "/test/current-playback",
      currentResume = "/test/current-resume";
    ui.setProps({ endpoint: currentPlayback, resumeEndpoint: currentResume });
    assert.equal(staleResume.options.signal.aborted, true);
    await ui.response(ui.pending(currentPlayback), {
      manifestUrl: "/test/current.m3u8",
      mediaRevision: "current",
    });
    await ui.response(ui.pending(currentResume), saved(7000, "current", 4));
    await ui.response(staleResume, saved(90000, "next", 8));
    ui.event("onLoadedMetadata");
    assert.equal(ui.element.src, "/test/current.m3u8");
    assert.equal(ui.element.currentTime, 7);
    ui.element.currentTime = 9;
    ui.event("onPause");
    assert.equal(ui.writes[0].url, currentResume);
    assert.deepEqual(await ui.acknowledge(ui.writes[0]), {
      resumeScope,
      mediaRevision: "current",
      positionMs: 9000,
      expectedVersion: 4,
    });
    ui.close();
    assert.equal(ui.element.src, "");
    assert.equal(ui.document.listeners.get("visibilitychange").size, 0);
    assert.equal(ui.window.listeners.get("pagehide").size, 0);
    assert.equal(ui.timers.size, 0);
  } finally {
    ui.close();
  }
});

test("resume fetch failure leaves the video playable without writing an uninitialised session", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/lesson.m3u8",
      mediaRevision: "revision-1",
    });
    await ui.fail(ui.pending(resumeEndpoint));
    assert.equal(ui.element.src, "/test/lesson.m3u8");
    assert.match(textOf(ui.tree), /Your saved place is unavailable. You can keep watching/);
    assert.doesNotMatch(
      textOf(ui.tree),
      /Preparing your video|Video playback is temporarily unavailable/,
    );
    ui.event("onLoadedMetadata");
    ui.event("onLoadedData");
    assert.equal(ui.readyCount, 1);
    ui.element.currentTime = 15;
    ui.event("onPause");
    assert.equal(ui.writes.length, 0);
    assert.equal(ui.timers.size, 0);
    ui.click("Reconnect saved progress");
    assert.ok(ui.pending(playbackEndpoint), "failed resume load provides a functional retry");
  } finally {
    ui.close();
  }
});

test("a stalled resume read is aborted after four seconds so it does not prevent playback", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(ui.pending(playbackEndpoint), {
      manifestUrl: "/test/lesson.m3u8",
      mediaRevision: "revision-1",
    });
    const request = ui.pending(resumeEndpoint);
    request.options.signal.addEventListener(
      "abort",
      () => request.reject(new DOMException("Aborted", "AbortError")),
      { once: true },
    );
    const timeout = [...ui.timers.values()].find((timer) => timer.delay === 4000);
    assert.ok(timeout, "resume read has a bounded timeout");
    timeout.callback();
    await ui.flush();
    assert.equal(request.options.signal.aborted, true);
    assert.equal(ui.element.src, "/test/lesson.m3u8");
    assert.match(textOf(ui.tree), /Your saved place is unavailable. You can keep watching/);
    assert.doesNotMatch(textOf(ui.tree), /Preparing your video/);
    ui.event("onLoadedMetadata");
    ui.event("onLoadedData");
    assert.equal(ui.readyCount, 1);
  } finally {
    ui.close();
  }
});

test("hiding or leaving a page saves the current playable lesson and removes listeners on unmount", async () => {
  const ui = await harness();
  try {
    await ui.start();
    ui.event("onLoadedMetadata");
    ui.element.currentTime = 41;
    ui.document.dispatch("visibilitychange");
    assert.equal(ui.writes.length, 0, "visible documents do not flush");
    ui.document.visibilityState = "hidden";
    ui.document.dispatch("visibilitychange");
    assert.equal((await ui.acknowledge(ui.writes[0])).positionMs, 41000);
    ui.element.currentTime = 45;
    ui.window.dispatch("pagehide");
    assert.equal((await ui.acknowledge(ui.writes[1])).positionMs, 45000);
    ui.close();
    ui.element.currentTime = 60;
    ui.window.dispatch("pagehide");
    ui.document.dispatch("visibilitychange");
    assert.equal(ui.writes.length, 2);
  } finally {
    ui.close();
  }
});

test("the study bar under TngoPlayer marks chapters and notes and drives ±10 s, slow motion, the A–B loop and frame step", async () => {
  const ui = await harness({
    chapters: [{ title: "Grip", seconds: 30 }],
    frame: { notes: [12] },
    frameRate: 25,
  });
  try {
    await ui.start(0);
    assert.equal(find(ui.tree, "video"), undefined, "TngoPlayer owns the media element");
    const player = walk(ui.tree).find((node) => node?.props?.manifestUrl);
    assert.equal(player.props.mode, "film");
    assert.equal(player.props.manifestUrl, "/test/lesson.m3u8");
    ui.event("onLoadedMetadata");
    ui.render();
    assert.equal(
      find(ui.tree, "div", (node) => node.props["data-frame-player"] === "true") !== undefined,
      true,
    );
    ui.press("Chapter · Grip");
    assert.equal(ui.element.currentTime, 30);
    ui.press("Note at 0:12");
    assert.equal(ui.element.currentTime, 12);
    ui.press("Forward 10 seconds");
    assert.equal(ui.element.currentTime, 22);
    ui.press("Back 10 seconds");
    assert.equal(ui.element.currentTime, 12);
    ui.element.paused = false;
    ui.press("Next frame");
    assert.equal(ui.element.paused, true, "frame step pauses first");
    assert.equal(ui.element.currentTime, 12.04);
    ui.click("Slow-mo 0.25×");
    assert.equal(ui.element.playbackRate, 0.25);
    ui.element.dispatch("ratechange");
    ui.render();
    assert.equal(
      find(ui.tree, "button", (node) => textOf(node) === "Slow-mo 0.25×").props["aria-pressed"],
      true,
    );
    ui.element.currentTime = 20;
    ui.press("Set loop start");
    ui.element.currentTime = 25;
    ui.press("Set loop end");
    ui.element.currentTime = 25.5;
    ui.event("onTimeUpdate");
    assert.equal(ui.element.currentTime, 20, "the A–B loop returns to A");
    ui.press("Clear loop");
    ui.element.currentTime = 26;
    ui.event("onTimeUpdate");
    assert.equal(ui.element.currentTime, 26);
  } finally {
    ui.close();
  }
});
