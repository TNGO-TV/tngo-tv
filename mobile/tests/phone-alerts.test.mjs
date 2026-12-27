import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { AppError, errorMessage } from "../src/contracts.ts";
import { object } from "../src/site-data.ts";
import {
  acknowledgeAlertRemoval,
  enqueueAlertRemoval,
  holdPendingAlertIntent,
  parseAlertState,
  pruneExpiredRemovals,
  recordAlertEnrollment,
  serializeAlertState,
} from "../src/phone-alerts-state.ts";

const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const nodes = (value) =>
  !value || typeof value !== "object"
    ? []
    : Array.isArray(value)
      ? value.flatMap(nodes)
      : [value, ...nodes(value.children)];
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Runs the shipped file with the phone, its permission question and the site replaced. */
async function phone({
  platform = "android",
  offered = true,
  permission = { granted: false, canAskAgain: true },
  answer = true,
  saved,
  silent = false,
} = {}) {
  const source = await readFile(new URL("../src/phone-alerts.tsx", import.meta.url), "utf8");
  const tree = ts.createSourceFile(
    "a.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = tree.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(tree))
    .join("\n")
    .replace('import("expo-notifications")', "Promise.resolve(notifications)");
  const store = new Map(saved ? [["tngo-alerts", saved]] : []);
  const calls = [];
  const asked = [];
  let slots = [];
  let cursor = 0;
  let effects = [];
  const state = { fail: false, last: null, tapped: undefined, settingsOpened: 0 };
  const dependencies = {
    React: { createElement: h },
    AppError,
    errorMessage,
    object,
    acknowledgeAlertRemoval,
    enqueueAlertRemoval,
    holdPendingAlertIntent,
    parseAlertState,
    pruneExpiredRemovals,
    recordAlertEnrollment,
    serializeAlertState,
    Action: "Action",
    Copy: "Copy",
    View: "View",
    Platform: { OS: platform },
    AppState: { addEventListener: () => ({ remove() {} }) },
    Linking: { openSettings: async () => void state.settingsOpened++ },
    randomUUID: () => "key",
    SecureStore: {
      getItemAsync: async (key) => store.get(key) ?? null,
      setItemAsync: async (key, value) => void store.set(key, value),
      deleteItemAsync: async (key) => void store.delete(key),
    },
    notifications: {
      AndroidImportance: { DEFAULT: 3 },
      setNotificationChannelAsync: async (id) => void asked.push(`channel ${id}`),
      requestPermissionsAsync: async () => {
        asked.push("question");
        permission = { granted: answer, canAskAgain: answer };
        return permission;
      },
      getPermissionsAsync: async () => permission,
      getDevicePushTokenAsync: () =>
        silent ? new Promise(() => {}) : Promise.resolve({ data: "phone-address" }),
      setNotificationHandler: (handler) => (state.handler = handler),
      addNotificationResponseReceivedListener(listener) {
        state.tapped = listener;
        return { remove: () => (state.tapped = undefined) };
      },
      getLastNotificationResponse: () => state.last,
      clearLastNotificationResponse: () => (state.last = null),
    },
    useState(initial) {
      const index = cursor++;
      slots[index] ??= { value: initial };
      return [slots[index].value, (value) => (slots[index].value = value)];
    },
    useRef(initial) {
      return (slots[cursor++] ??= { current: initial });
    },
    useCallback: (callback) => callback,
    useEffect: (run) => effects.push(run),
  };
  const key = `__alerts_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  delete globalThis[key];
  const api = {
    async request(path, parse, options) {
      if (state.fail) throw new AppError("OFFLINE");
      if (path.endsWith("/settings"))
        return parse({ store: true, alerts: { android: offered, ios: offered } });
      calls.push([path, options.body, options.auth]);
      return parse({ ok: true });
    },
  };
  const run = async (render) => {
    cursor = 0;
    effects = [];
    const output = render();
    const cleanups = effects.map((effect) => effect());
    await settle();
    return { output, stop: () => cleanups.forEach((cleanup) => cleanup?.()) };
  };
  const screen = async () => {
    await run(() => module.PhoneAlerts({ api }));
    cursor = 0;
    const output = module.PhoneAlerts({ api });
    const button = nodes(output).find((node) => node.type === "Action");
    return {
      label: button?.props.label,
      text: nodes(output)
        .filter((node) => node.type === "Copy")
        .flatMap((node) => node.children)
        .join(" "),
      async tap() {
        button.props.onPress();
        await settle();
        return screen();
      },
    };
  };
  return { ...module, api, asked, calls, run, screen, state, store };
}

test("the choice is missing until the site can send alerts to this kind of phone", async () => {
  const f = await phone({ offered: false });
  assert.equal((await f.screen()).label, undefined);
  assert.equal(f.alertsOffered({ store: true }, "ios"), false);
  assert.equal(f.alertsOffered({ alerts: { ios: true, android: false } }, "ios"), true);
  assert.equal(f.alertsOffered({ alerts: { ios: true, android: false } }, "android"), false);
});

test("the phone's question comes only after a tap, and yes registers the phone", async () => {
  const f = await phone();
  let screen = await f.screen();
  assert.equal(screen.label, "Turn on alerts");
  assert.deepEqual(f.asked, []);
  screen = await screen.tap();
  assert.deepEqual(f.asked, ["channel social", "question"]);
  assert.deepEqual(f.calls, [
    ["/api/mobile/v1/alerts", { on: true, platform: "android", token: "phone-address" }, undefined],
  ]);
  assert.equal(screen.label, "Turn off alerts");
  screen = await screen.tap();
  assert.deepEqual(f.calls[1], [
    "/api/mobile/v1/alerts",
    { on: false, token: "phone-address" },
    "optional",
  ]);
  assert.equal(screen.label, "Turn on alerts");
  assert.equal(f.store.size, 0);
});

test("no is respected: nothing is sent and the button leads to the phone's settings", async () => {
  const f = await phone({ platform: "ios", answer: false });
  const screen = await (await f.screen()).tap();
  assert.deepEqual(f.calls, []);
  assert.equal(screen.label, "Open settings");
  await screen.tap();
  assert.equal(f.state.settingsOpened, 1);
});

test("a failed registration says so and leaves alerts off", async () => {
  const f = await phone();
  const screen = await f.screen();
  f.state.fail = true;
  const after = await screen.tap();
  assert.equal(after.label, "Turn on alerts");
  assert.ok(after.text.includes(errorMessage.OFFLINE));
  assert.equal(f.store.size, 0);
});

test("a phone that gets no answer from Apple stops waiting and can try again", async (t) => {
  const f = await phone({ platform: "ios", silent: true });
  const screen = await f.screen();
  const real = globalThis.setTimeout;
  // Only the 15-second wait is hurried.
  t.mock.method(globalThis, "setTimeout", (run, wait) => real(run, wait === 15_000 ? 1 : wait));
  const after = await screen.tap();
  assert.equal(after.label, "Turn on alerts");
  assert.ok(after.text.includes(errorMessage.UNAVAILABLE));
  assert.deepEqual(f.calls, []);
});

test("signing out takes the phone off the list, also when the phone was offline", async () => {
  const f = await phone({ saved: "phone-address", permission: { granted: true } });
  f.state.fail = true;
  await f.forgetPhone(f.api);
  assert.equal(f.store.get("tngo-alerts"), "off:phone-address");
  f.state.fail = false;
  // Even when somebody else is signed in by then, they never inherit the choice.
  await f.run(() => f.useAlertUpkeep(f.api, true, true));
  assert.deepEqual(f.calls, [
    ["/api/mobile/v1/alerts", { on: false, token: "phone-address" }, "optional"],
  ]);
  assert.equal(f.store.size, 0);
});

test("each start refreshes the address, and a permission taken away ends it", async () => {
  const kept = await phone({ saved: "old-address", permission: { granted: true } });
  await kept.run(() => kept.useAlertUpkeep(kept.api, true, true));
  assert.equal(kept.calls[0][1].token, "phone-address");
  assert.equal(kept.store.get("tngo-alerts"), "phone-address");
  const taken = await phone({ saved: "old-address" });
  await taken.run(() => taken.useAlertUpkeep(taken.api, true, true));
  assert.deepEqual(taken.calls[0][1], { on: false, token: "old-address" });
  const never = await phone();
  await never.run(() => never.useAlertUpkeep(never.api, true, true));
  assert.deepEqual(never.calls, []);
  assert.deepEqual(never.asked, []);
});

const alert = (data) => ({ request: { content: { data } } });
test("a tapped alert opens the list or the chats, also when the tap started the app", async () => {
  const f = await phone();
  const opened = [];
  f.state.last = { notification: alert({ kind: "message" }) };
  const { stop } = await f.run(() => f.useAlertTaps((messages) => opened.push(messages)));
  assert.deepEqual(opened, [true]);
  assert.equal(f.state.last, null);
  f.state.tapped({ notification: alert({ kind: "follow" }) });
  f.state.tapped({ notification: alert(null) });
  f.state.tapped({ notification: alert({ kind: "message" }) });
  assert.deepEqual(opened, [true, false, false, true]);
  const shown = async (data) =>
    (await f.state.handler.handleNotification(alert(data))).shouldShowBanner;
  assert.equal(await shown({ kind: "follow" }), true);
  assert.equal(await shown({ kind: "message" }), false);
  stop();
  assert.equal(f.state.tapped, undefined);
});
