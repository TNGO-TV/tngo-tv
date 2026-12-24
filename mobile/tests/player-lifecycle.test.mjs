import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Execute the actual Player functions with controlled commit/abandon and native
// event/handle boundaries. No device decoding or native acceptance is inferred.
async function component(dependencies) {
  const source = await readFile(new URL("../src/player.tsx", import.meta.url), "utf8");
  const tree = ts.createSourceFile("player.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = tree.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(tree)).join("\n");
  const key = `__player_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: "h", jsxFragmentFactory: "Fragment" },
  }).outputText;
  try { return (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).Player; }
  finally { delete globalThis[key]; }
}
const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const nodes = (value) => !value || typeof value !== "object" ? [] : Array.isArray(value) ? value.flatMap(nodes) : [value, ...nodes(value.children)];
const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
function nativeHandle(manifest) {
  const listeners = new Map();
  let position = 0;
  const handle = {
    manifest, availableSubtitleTracks: [], subtitleTrack: null, status: "readyToPlay", playing: false, duration: 100, seeks: [], paused: 0, played: 0, released: false,
    get currentTime() { return position; },
    set currentTime(value) { assert.equal(this.released, false); this.seeks.push(value); position = value; },
    pause() { assert.equal(this.released, false); this.paused++; this.playing = false; },
    play() { assert.equal(this.released, false); this.played++; this.playing = true; },
    addListener(name, callback) { const set = listeners.get(name) ?? new Set(); set.add(callback); listeners.set(name, set); return { remove: () => set.delete(callback) }; },
    emit(name, value) { for (const callback of listeners.get(name) ?? []) callback(value); },
    listenerCount() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0); },
    release() { this.released = true; },
  };
  return handle;
}
async function mountedPlayer() {
  let cursor = 0, slots = [], pending = [], resources = [], retired = [], key, currentTree, enabled = true, nativeAllowed = true, Player;
  const handles = [];
  const effect = (kind) => (run, deps) => {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) pending.push({ kind, index, run, deps });
  };
  const deps = {
    h, Fragment: "Fragment", View: "View", Text: "Text", Pressable: "Pressable", VideoView: "VideoView", Action: "Action", Copy: "Copy", FoundationIcon: "FoundationIcon", seekPlayer(player, seconds) { player.currentTime = seconds; }, StoryWindow: "StoryWindow", colors: {}, styles: {}, LessonPlaybackAccess: {}, NativeAccess: {},
    useContext: (context) => context === deps.NativeAccess ? nativeAllowed : enabled,
    useRef(value) { const index = cursor++; return slots[index] ??= { current: value }; },
    useCallback(callback, dependencies) { const index = cursor++; if (!same(slots[index]?.deps, dependencies)) slots[index] = { deps: dependencies, callback }; return slots[index].callback; },
    useLayoutEffect: effect("layout"), useEffect: effect("passive"),
    useFocusEffect(callback) { effect("focus")(callback, [callback]); },
    useVideoPlayer(manifest, setup) {
      const index = cursor++;
      if (!slots[index] || slots[index].manifest !== manifest) {
        if (slots[index]) retired.push(slots[index]);
        const handle = nativeHandle(manifest); setup(handle); handles.push(handle);
        resources.push(handle); slots[index] = handle;
      }
      return slots[index];
    },
    useEvent(handle, name) { return name === "playingChange" ? { isPlaying: handle.playing } : name === "availableSubtitleTracksChange" ? {availableSubtitleTracks:handle.availableSubtitleTracks} : name === "subtitleTrackChange" ? {subtitleTrack:handle.subtitleTrack} : { status: handle.status }; },
  };
  Player = await component(deps);
  const unmount = () => {
    // React layout cleanup runs first. Expo's native hook registers its passive
    // release before the later navigation/listener effects in ActivePlayer.
    for (const slot of slots) if (slot?.kind === "layout") slot.cleanup?.();
    resources.forEach((handle) => handle.release());
    for (const slot of slots) if (slot?.kind !== "layout") slot?.cleanup?.();
    slots = []; resources = []; retired = []; pending = []; key = undefined; currentTree = null;
  };
  const render = (props, commit = true) => {
    const element = Player(props);
    if (!element) { if (commit) unmount(); return null; }
    if (key !== undefined && key !== element.props.key && commit) unmount();
    key = element.props.key; cursor = 0; pending = [];
    const tree = element.type(element.props);
    if (commit) {
      for (const kind of ["layout", "focus", "passive"]) for (const change of pending.filter((entry) => entry.kind === kind)) {
        slots[change.index]?.cleanup?.(); slots[change.index] = { kind: change.kind, deps: change.deps, cleanup: change.run() };
      }
      // The Expo hook releases a replaced handle after commit, even without a
      // React key. Model that separately from component-local once/revision refs.
      for (const handle of retired) { handle.release(); resources = resources.filter((current) => current !== handle); }
      retired = []; currentTree = tree;
    }
    pending = []; return tree;
  };
  return { handles, render, unmount, blur() { for (const slot of slots) if (slot?.kind === "focus") { slot.cleanup?.(); slot.cleanup = undefined; } }, enable(value) { enabled = value; }, nativeEnable(value) { nativeAllowed = value; }, get tree() { return currentTree; } };
}
function props(overrides = {}) {
  return { manifest: "https://stream.mux.com/one.m3u8", portrait: false, onPlay() {}, onEnd() {}, onFail() {}, onFlip() {}, flipReady: false, ...overrides };
}
test("uncommitted renders cannot replace callbacks used by the committed native player", async () => {
  const ui = await mountedPlayer(); const events = [];
  const initial = props({ onTime: (value) => events.push(["committed", value]), onEnd: () => events.push(["committed-end"]) });
  ui.render(initial); const handle = ui.handles[0];
  ui.render({ ...initial, onTime: (value) => events.push(["abandoned", value]), onEnd: () => events.push(["abandoned-end"]) }, false);
  handle.emit("timeUpdate", { currentTime: 2 }); handle.emit("playToEnd");
  assert.deepEqual(events, [["committed", 2], ["committed-end"]]);
  ui.render({ ...initial, onTime: (value) => events.push(["latest", value]) });
  handle.emit("timeUpdate", { currentTime: 3 }); assert.deepEqual(events.at(-1), ["latest", 3]);
  assert.equal(handle.listenerCount(), 2); ui.unmount(); assert.equal(handle.listenerCount(), 0);
});
test("committed play/error notifications remain once per source and use current callbacks", async () => {
  const ui = await mountedPlayer(); const events = [];
  const initial = props({ onPlay: () => events.push("old-play"), onFail: () => events.push("old-fail") });
  ui.render(initial); const first = ui.handles[0]; first.playing = true;
  const next = { ...initial, onPlay: () => events.push("new-play"), onFail: () => events.push("new-fail") };
  ui.render(next); ui.render(next); first.status = "error"; ui.render(next); ui.render(next);
  assert.deepEqual(events, ["new-play", "new-fail"]);
  ui.render({ ...next, manifest: "https://stream.mux.com/two.m3u8" });
  assert.equal(first.released, true, "source switch unmounts the previous native player");
  const second = ui.handles[1]; second.playing = true; second.status = "error";
  ui.render({ ...next, manifest: second.manifest });
  assert.deepEqual(events, ["new-play", "new-fail", "new-play", "new-fail"]); ui.unmount();
});
test("absolute seek keeps precision, clamping, readiness and per-source revision semantics", async () => {
  const ui = await mountedPlayer(); const initial = props({ seekTo: { seconds: 37.125, revision: 1 } });
  ui.render(initial); const first = ui.handles[0];
  assert.deepEqual(first.seeks, [37.125]); ui.render({ ...initial }); assert.deepEqual(first.seeks, [37.125]);
  first.status = "loading"; ui.render({ ...initial, seekTo: { seconds: 250, revision: 2 } }); assert.equal(first.seeks.length, 1);
  first.status = "readyToPlay"; ui.render({ ...initial, seekTo: { seconds: 250, revision: 2 } });
  ui.render({ ...initial, seekTo: { seconds: -7, revision: 3 } }); ui.render({ ...initial, seekTo: { seconds: NaN, revision: 4 } });
  assert.deepEqual(first.seeks, [37.125, 100, 0]);
  ui.render({ ...initial, manifest: "https://stream.mux.com/two.m3u8", seekTo: { seconds: 37.125, revision: 3 } });
  assert.equal(first.released, true); assert.deepEqual(ui.handles[1].seeks, [37.125], "a new source must accept the previous source's seek revision"); ui.unmount();
});
test("Play starts a film again once it has ended, and resumes it anywhere else", async () => {
  const ui = await mountedPlayer(); const initial = props(); ui.render(initial); const handle = ui.handles[0];
  const press = () => nodes(ui.tree).find((node) => node.props.accessibilityLabel === "Play").props.onPress();
  handle.currentTime = 42; handle.seeks.length = 0; press();
  assert.deepEqual([handle.seeks, handle.played], [[], 1]);
  handle.playing = false; handle.currentTime = 99.98; handle.seeks.length = 0; ui.render(initial); press();
  assert.deepEqual([handle.seeks, handle.played], [[0], 2]);
  // A length that is not known yet is not an end.
  handle.playing = false; handle.duration = 0; handle.currentTime = 0; handle.seeks.length = 0; ui.render(initial); press();
  assert.deepEqual([handle.seeks, handle.played], [[], 3]); ui.unmount();
});
test("play/pause, access suspension and resource/listener cleanup preserve native ownership", async () => {
  const ui = await mountedPlayer(); const initial = props(); ui.render(initial); const handle = ui.handles[0];
  assert.equal(handle.staysActiveInBackground, false); assert.equal(handle.timeUpdateEventInterval, 0.5);
  let control = nodes(ui.tree).find((node) => node.props.accessibilityLabel === "Play"); control.props.onPress(); assert.equal(handle.played, 1);
  ui.render(initial); control = nodes(ui.tree).find((node) => node.props.accessibilityLabel === "Pause"); control.props.onPress(); assert.equal(handle.paused, 1);
  ui.render({ ...initial, pauseRequested: true }); assert.equal(handle.paused, 2);
  ui.blur(); assert.equal(handle.paused, 3, "ordinary navigation blur still pauses the live player");
  ui.enable(false); assert.equal(ui.render(initial), null); assert.equal(handle.released, true); assert.equal(handle.listenerCount(), 0); assert.equal(handle.paused, 3);
  ui.enable(true); ui.render(initial); assert.equal(ui.handles.length, 2); assert.equal(ui.handles[1].released, false); ui.unmount();
});

test("app access suspension releases playback even when lesson access remains allowed", async () => {
 const ui = await mountedPlayer(); ui.render(props()); const handle = ui.handles[0];
 ui.nativeEnable(false); assert.equal(ui.render(props()), null); assert.equal(handle.released, true);
 ui.nativeEnable(true); ui.render(props()); assert.equal(ui.handles.length, 2); ui.unmount();
});

test("captions use an actual available track and full-screen delegates to the mounted video view", async () => {
 const ui=await mountedPlayer();const initial=props();ui.render(initial);const handle=ui.handles[0];
 assert.equal(nodes(ui.tree).find(node=>node.props.label==='Captions').props.disabled,true);
 const track={id:'english',language:'en',label:'English'};handle.availableSubtitleTracks=[track];ui.render(initial);
 nodes(ui.tree).find(node=>node.props.label==='Captions').props.onPress();assert.equal(handle.subtitleTrack,track);
 ui.render(initial);nodes(ui.tree).find(node=>node.props.label==='Captions').props.onPress();assert.equal(handle.subtitleTrack,null);
 let fullscreen=0;nodes(ui.tree).find(node=>node.type==='VideoView').props.ref.current={enterFullscreen:async()=>{fullscreen++;}};
 nodes(ui.tree).find(node=>node.props.label==='Full screen').props.onPress();await Promise.resolve();assert.equal(fullscreen,1);ui.unmount();
});
