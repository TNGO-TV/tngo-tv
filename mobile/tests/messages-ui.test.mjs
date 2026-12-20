import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Exercise production UI/controller code with synthetic native/API boundaries.
// No crypto implementation, relay implementation, keys, or real accounts are used.
const source = await readFile(new URL("../src/messages-screen.tsx", import.meta.url), "utf8");
const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const nodes = (tree) =>
  !tree || typeof tree !== "object"
    ? []
    : Array.isArray(tree)
      ? tree.flatMap(nodes)
      : [tree, ...nodes(tree.children)];
const find = (tree, predicate) => nodes(tree).find(predicate);
const button = (tree, label) =>
  find(tree, (n) => n.props.label === label || n.props.accessibilityLabel === label);
const text = (tree) => JSON.stringify(tree);
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise(setImmediate);
};
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
function hooks() {
  let cursor = 0,
    effects = [];
  const slots = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const scheduler = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [
        slots[i],
        (v) => {
          slots[i] = typeof v === "function" ? v(slots[i]) : v;
        },
      ];
    },
    useMemo(fn, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() };
      return slots[i].value;
    },
    useCallback(fn, deps) {
      return scheduler.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps))
        effects.push(() => {
          slots[i]?.cleanup?.();
          slots[i] = { deps, cleanup: fn() };
        });
    },
    useSyncExternalStore(_subscribe, snapshot) {
      return snapshot();
    },
    useFocusEffect(fn) {
      scheduler.useEffect(fn, [fn]);
    },
    render(fn, props) {
      cursor = 0;
      effects = [];
      const result = fn(props);
      for (const effect of effects) effect();
      return result;
    },
    dispose() {
      for (const slot of slots) slot?.cleanup?.();
    },
  };
  return scheduler;
}
const colors = {
  panel: "#FFFFFF",
  page: "#F6F7F4",
  text: "#111412",
  body: "#2E3430",
  muted: "#5C655F",
  raised: "#EEF0EB",
  tint: "#F1F6D4",
  olive: "#4B5700",
  border: "#DFE3DC",
};
const device = { bundle: { accountId: "account-a", deviceId: "device-a" } };
const otherDevice = { accountId: "account-b", deviceId: "device-b", profileId: "peer" };
const direct = {
  id: "dm-one",
  name: "Ada",
  kind: "dm",
  event_id: null,
  owner_profile_id: "me",
  epoch: 1,
  membership: "membership",
  devices: [{ ...device.bundle, profileId: "me" }, otherDevice],
  members: [
    { id: "me", name: "Me" },
    { id: "peer", name: "Ada" },
  ],
};
async function fixture(overrides = {}) {
  const scheduler = hooks(),
    calls = [],
    apiCalls = [],
    app = { listener: null };
  let localState = {
      history: [],
      pins: {},
      encryptedConversations: [],
      protocolState: {},
      version: 1,
    },
    groups = [direct];
  let account = "account-a",
    openFailure = false,
    enrollFailure = false,
    capabilityEnabled = true;
  const storage = {
    device: async () => {
      calls.push(["device"]);
      return device;
    },
    read: async () => structuredClone(localState),
  };
  const client = {
    close: () => calls.push(["close"]),
    enroll: async () => {
      calls.push(["enroll"]);
      if (enrollFailure) throw Error("enrollment unavailable");
    },
    groups: async () => groups,
    poll: async () => structuredClone(localState),
    rooms: async () => ({
      events: [{ id: "event-one", name: "Calendar meetup" }],
      rooms: [{ id: "public-one", name: "Event discussion", event_id: "event-one" }],
    }),
    devices: async () => [
      { device_id: "device-a", revoked_at: null, prekey_expires_at: 1 },
      { device_id: "other-linked", revoked_at: null, prekey_expires_at: 1 },
    ],
    create: async (name, kind, members, eventId) => {
      calls.push(["create", name, kind, members, eventId]);
      const group = { ...direct, id: "created", name, kind, event_id: eventId };
      groups = [...groups, group];
      return group;
    },
    join: async (id) => {
      calls.push(["join", id]);
      const group = { ...direct, id, kind: "public", name: "Event discussion" };
      groups = [...groups, group];
      return group;
    },
    pin: async (bundle, confirmed) => {
      calls.push(["pin", bundle.deviceId, confirmed]);
      localState.pins[bundle.deviceId] = confirmed;
    },
    remove: async (id, member) => {
      calls.push(["remove", id, member]);
      return direct;
    },
    revoke: async (id) => {
      calls.push(["revoke", id]);
    },
    send: async (id, body, disappear) => {
      calls.push(["send", id, body, disappear]);
      localState.history.push({
        id: "out-one",
        conversationId: id,
        body,
        createdAt: Date.now(),
        expiresAt: null,
        senderDeviceId: "device-a",
      });
    },
    ...overrides.client,
  };
  const transport = {
    clear: () => calls.push(["clear"]),
    request: async (input) => {
      calls.push(["capability", input]);
      return { enabled: capabilityEnabled, accountId: account };
    },
  };
  const api = {
    request: async (path, _parse, options) => {
      apiCalls.push({ path, options });
      if (path === "/api/social/messages")
        return {
          contacts: [{ id: "peer", name: "Ada", type: "viewer" }],
          conversations: [
            {
              id: "archive-one",
              peer: { id: "peer", name: "Ada", type: "viewer" },
              preview: "Legacy only",
              unread: 1,
            },
          ],
          unread: 1,
        };
      if (path.startsWith("/api/social/messages/peer"))
        return {
          profile: { id: "peer", name: "Ada", type: "viewer" },
          items: [
            {
              id: "old-message",
              body: "Legacy only",
              createdAt: "2026-12-19T12:00:00Z",
              sharedFlare: false,
              flare: null,
            },
          ],
          next: null,
          muted: false,
        };
      if (path === "/api/social/flares")
        return [{ id: "flare-one", status: "published", caption: "Published Flare" }];
      throw Error("Unexpected API route " + path);
    },
  };
  const usePublicResource = (fn) => {
    const [state, setState] = scheduler.useState({});
    scheduler.useEffect(() => {
      let alive = true;
      void fn(new AbortController().signal).then((data) => {
        if (alive) setState({ data });
      });
      return () => {
        alive = false;
      };
    }, [fn]);
    return state;
  };
  const dependencies = {
    ...scheduler,
    h,
    React: { Fragment: "Fragment" },
    View: "View",
    Text: "Text",
    TextInput: "TextInput",
    Pressable: "Pressable",
    Modal: "Modal",
    ScrollView: "ScrollView",
    Copy: "Copy",
    ReportButton: "ReportButton",
    SocialStatus: "SocialStatus",
    SecurityExplainerScreen: "SecurityExplainerScreen",
    TngoMessagesIcon: "MessagesIcon",
    TngoGroupSquadIcon: "SquadIcon",
    TngoE2eeLockIcon: "LockIcon",
    TngoDisappearingTimerIcon: "TimerIcon",
    useThemeColors: () => colors,
    useThemeMode: () => "light",
    useAuth: () => ({ userId: account, getToken: async () => "synthetic" }),
    usePublicResource,
    parseMessageInbox: (v) => v,
    parseMessageHistory: (v) => v,
    parseSocialFeed: (v) => v,
    socialId: (v) => v,
    AppState: {
      currentState: "active",
      addEventListener: (_name, fn) => {
        app.listener = fn;
        return {
          remove: () => {
            app.listener = null;
          },
        };
      },
    },
    setInterval: () => 1,
    clearInterval: () => {},
    createE2eeTransport: () => transport,
    openAccountE2eeData: async (id) => {
      calls.push(["open", id]);
      if (openFailure) throw Error("storage unavailable");
      return storage;
    },
    clearAccountE2eeData: async (id) => calls.push(["reset", id]),
    createE2eeSession: () => {
      calls.push(["session"]);
      return client;
    },
    getRandomBytes: () => {
      throw Error("UI must not implement crypto");
    },
    fingerprint: (bundle) => "fingerprint-" + bundle.deviceId,
    ...overrides.dependencies,
  };
  const ast = ts.createSourceFile(
    "messages-screen.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "messages_ui_" + crypto.randomUUID();
  globalThis[key] = dependencies;
  const code = ts.transpileModule(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}\nexport {MessagesExperience,LegacyArchive,MessageBubble,MessageButton};`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  delete globalThis[key];
  const props = {
    api,
    width: 350,
    userId: account,
    getToken: async () => "synthetic",
    open() {},
    profile() {},
    flare() {},
  };
  return {
    ...mod,
    client,
    storage,
    transport,
    calls,
    apiCalls,
    props,
    scheduler,
    render: () => scheduler.render(mod.MessagesExperience, props),
    state: () => localState,
    setHistory: (history) => {
      localState.history = history;
    },
    setPins: (pins) => {
      localState.pins = pins;
    },
    setGroups: (value) => {
      groups = value;
    },
    failStorage: (value) => {
      openFailure = value;
    },
    failEnrollment: (value) => {
      enrollFailure = value;
    },
    enabled: (value) => {
      capabilityEnabled = value;
    },
    account: (value) => {
      account = value;
    },
    background: () => app.listener?.("background"),
    dispose: () => scheduler.dispose(),
  };
}

test("capability enables automatic storage/session enrollment exactly once without an enable button", async () => {
  const f = await fixture();
  f.render();
  await settle();
  const tree = f.render();
  assert.deepEqual(
    f.calls
      .filter(([name]) => ["open", "device", "session", "enroll"].includes(name))
      .map(([name]) => name),
    ["open", "device", "session", "enroll"],
  );
  assert.equal(f.calls.find(([name]) => name === "open")[1], "account-a");
  assert.ok(!text(tree).includes("Enable on this device"));
  assert.deepEqual(
    nodes(tree)
      .filter((n) => n.props.accessibilityRole === "tab")
      .map((n) => [n.props.accessibilityLabel, n.props.accessibilityState.selected]),
    [
      ["Chats", true],
      ["Events", false],
      ["Legacy", false],
    ],
  );
  f.dispose();
  assert.ok(f.calls.some(([name]) => name === "close"));
});

test("disabled capability never opens keys or creates a client and never falls back to a legacy composer", async () => {
  const f = await fixture();
  f.enabled(false);
  f.render();
  await settle();
  const tree = f.render();
  assert.equal(
    f.calls.some(([name]) => name === "open" || name === "session"),
    false,
  );
  assert.ok(text(tree).includes("Encrypted messaging is unavailable"));
  assert.equal(button(tree, "+ New").props.disabled, true);
  assert.equal(button(tree, "Send"), undefined);
  assert.equal(
    nodes(tree).find((n) => n.props.accessibilityLabel === "Chats").props.accessibilityState
      .selected,
    true,
  );
  f.dispose();
});

for (const failure of ["storage", "enrollment"])
  test(`${failure} failure is closed and explicit retry enrolls without any legacy write`, async () => {
    const f = await fixture();
    failure === "storage" ? f.failStorage(true) : f.failEnrollment(true);
    f.render();
    await settle();
    let tree = f.render();
    assert.ok(button(tree, "Retry secure connection"));
    assert.equal(button(tree, "+ New").props.disabled, true);
    assert.equal(button(tree, "Send"), undefined);
    assert.ok(f.apiCalls.every((c) => !c.options?.body));
    f.failStorage(false);
    f.failEnrollment(false);
    button(tree, "Retry secure connection").props.onPress();
    await settle();
    tree = f.render();
    assert.equal(button(tree, "+ New").props.disabled, false);
    assert.ok(!text(tree).includes("Legacy only"));
    f.dispose();
  });

test("late enrollment cannot restore a stopped screen or contaminate another account", async () => {
  const gate = deferred();
  const f = await fixture({ client: { enroll: () => gate.promise } });
  const controller = f.createMessagesController(f.transport);
  const pending = controller.start();
  await settle();
  controller.stop();
  gate.resolve();
  await pending;
  assert.equal(controller.snapshot().phase, "paused");
  assert.deepEqual(controller.snapshot().history, []);
  assert.equal(controller.snapshot().device, null);
  f.account("account-b");
  assert.equal(f.MessagesScreen(f.props).props.key, "account-b");
  assert.ok(f.calls.some(([name]) => name === "close"));
});

test("a late refresh after stop cannot reveal local message history", async () => {
  const f = await fixture();
  const controller = f.createMessagesController(f.transport);
  await controller.start();
  const gate = deferred();
  f.client.poll = () => gate.promise;
  const pending = controller.refresh();
  await settle();
  controller.stop();
  gate.resolve({ ...f.state(), history: [{ id: "private", body: "Private old account" }] });
  await pending;
  assert.equal(controller.snapshot().phase, "paused");
  assert.deepEqual(controller.snapshot().history, []);
});

test("New Squad Group chooses members and optional event, then opens the created encrypted thread", async () => {
  const f = await fixture();
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "+ New").props.onPress();
  tree = f.render();
  button(tree, "+ New Squad Group").props.onPress();
  tree = f.render();
  button(tree, "Squad name").props.onChange("Weekend squad");
  button(tree, "Ada").props.onPress();
  button(tree, "Calendar meetup").props.onPress();
  tree = f.render();
  assert.equal(button(tree, "Create encrypted squad").props.disabled, false);
  button(tree, "Create encrypted squad").props.onPress();
  await settle();
  tree = f.render();
  assert.deepEqual(
    f.calls.find(([name]) => name === "create"),
    ["create", "Weekend squad", "squad", ["peer"], "event-one"],
  );
  assert.ok(button(tree, "Manage Squad"));
  assert.ok(text(tree).includes("Weekend squad"));
  f.dispose();
});

test("Security & Devices contains fingerprints, explicit comparison, revocation and the explainer", async () => {
  const f = await fixture();
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "Open Ada").props.onPress();
  tree = f.render();
  assert.equal(button(tree, "Send").props.disabled, true);
  button(tree, "Security & Devices").props.onPress();
  tree = f.render();
  assert.ok(find(tree, (n) => n.props.title === "Security & Devices" && n.props.visible));
  assert.ok(text(tree).includes("fingerprint-device-a"));
  assert.ok(find(tree, (n) => n.type === "SecurityExplainerScreen"));
  assert.equal(
    f.calls.some(([name]) => name === "pin"),
    false,
  );
  button(tree, "Compared fingerprint for device-b").props.onChange("fingerprint-device-b");
  tree = f.render();
  button(tree, "Confirm comparison").props.onPress();
  await settle();
  tree = f.render();
  assert.deepEqual(
    f.calls.find(([name]) => name === "pin"),
    ["pin", "device-b", "fingerprint-device-b"],
  );
  button(tree, "Revoke linked device 2").props.onPress();
  await settle();
  assert.deepEqual(
    f.calls.find(([name]) => name === "revoke"),
    ["revoke", "other-linked"],
  );
  f.dispose();
});

test("Events joins a public room separately from private Chats", async () => {
  const f = await fixture();
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "Events").props.onPress();
  tree = f.render();
  button(tree, "Join Event discussion").props.onPress();
  await settle();
  tree = f.render();
  assert.deepEqual(
    f.calls.find(([name]) => name === "join"),
    ["join", "public-one"],
  );
  assert.ok(text(tree).includes("Public Event Match Room"));
  button(tree, "Chats").props.onPress();
  tree = f.render();
  assert.equal(button(tree, "Open Event discussion"), undefined);
  f.dispose();
});

test("Legacy is an explicit read-only archive with no sends, read receipts, or mute writes", async () => {
  const f = await fixture();
  const render = () => f.scheduler.render(f.LegacyArchive, f.props);
  render();
  await settle();
  let tree = render();
  button(tree, "Open archive with Ada").props.onPress();
  render();
  await settle();
  tree = render();
  assert.ok(text(tree).includes("Legacy only"));
  assert.equal(button(tree, "Send"), undefined);
  assert.equal(button(tree, "Message"), undefined);
  assert.ok(
    f.apiCalls.every(
      (c) => !c.options?.body && !c.path.endsWith("/read") && !c.path.endsWith("/mute"),
    ),
  );
  f.dispose();
});

test("Flare attachment travels only inside the encrypted text and delivery stays unconfirmed", async () => {
  const f = await fixture();
  f.setPins({ "device-b": "fingerprint-device-b" });
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "Open Ada").props.onPress();
  tree = f.render();
  button(tree, "Attach Flare").props.onPress();
  f.render();
  await settle();
  tree = f.render();
  button(tree, "Published Flare").props.onPress();
  tree = f.render();
  button(tree, "Message").props.onChange("Look at this");
  tree = f.render();
  button(tree, "Send").props.onPress();
  await settle();
  tree = f.render();
  assert.deepEqual(
    f.calls.find(([name]) => name === "send"),
    ["send", "dm-one", "Look at this\nhttps://tngo.tv/social/flares/flare-one", false],
  );
  const bubble = find(tree, (n) => n.props.item?.id === "out-one");
  assert.ok(bubble);
  const rendered = f.MessageBubble(bubble.props);
  assert.ok(text(rendered).includes("Delivery unconfirmed"));
  assert.ok(!text(rendered).includes("Delivered"));
  assert.ok(f.apiCalls.every((c) => !c.options?.body));
  f.dispose();
});

test("a send that persists before failure is not duplicated and is not labeled delivered", async () => {
  const f = await fixture();
  const controller = f.createMessagesController(f.transport);
  await controller.start();
  const gate = deferred();
  f.client.send = async (id, body) => {
    f.setHistory([
      {
        id: "pending",
        conversationId: id,
        body,
        senderDeviceId: "device-a",
        createdAt: 100,
        expiresAt: null,
      },
    ]);
    await gate.promise;
  };
  const sending = controller.send("dm-one", "Stored once", false);
  await settle();
  assert.equal(controller.snapshot().sending.body, "Stored once");
  gate.reject(Error("relay unavailable"));
  assert.equal(await sending, true);
  assert.equal(controller.snapshot().sending, null);
  assert.equal(controller.snapshot().history.length, 1);
  assert.ok(controller.snapshot().error);
  controller.stop();
});

test("unsupported 7d and existing-group additions stay unavailable instead of changing protocol contracts", async () => {
  const f = await fixture();
  f.setGroups([{ ...direct, kind: "squad" }]);
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "Open Ada").props.onPress();
  tree = f.render();
  button(tree, "Disappearing: Off").props.onPress();
  tree = f.render();
  assert.equal(button(tree, "7d").props.disabled, true);
  button(tree, "24h").props.onPress();
  tree = f.render();
  assert.ok(button(tree, "Disappearing: 24h"));
  button(tree, "Manage Squad").props.onPress();
  tree = f.render();
  assert.equal(button(tree, "Add member").props.disabled, true);
  assert.ok(button(tree, "Remove Ada"));
  f.dispose();
});

test("backgrounding hides private content and closes the enrolled session", async () => {
  const f = await fixture();
  f.setHistory([
    {
      id: "private",
      conversationId: "dm-one",
      body: "Private device history",
      senderDeviceId: "device-b",
      createdAt: 100,
      expiresAt: null,
    },
  ]);
  f.render();
  await settle();
  assert.ok(text(f.render()).includes("Private device history"));
  f.background();
  const tree = f.render();
  assert.ok(!text(tree).includes("Private device history"));
  assert.equal(tree.props.testID, "messages-paused");
  assert.ok(f.calls.some(([name]) => name === "close"));
  f.dispose();
});

test("revoking this device closes its session and retains a scoped local reset path", async () => {
  const f = await fixture();
  f.render();
  await settle();
  let tree = f.render();
  button(tree, "Security & Devices").props.onPress();
  tree = f.render();
  button(tree, "Revoke this device").props.onPress();
  await settle();
  tree = f.render();
  assert.ok(f.calls.some(([name, id]) => name === "revoke" && id === "device-a"));
  assert.ok(f.calls.some(([name]) => name === "close"));
  assert.ok(text(tree).includes("This device was revoked"));
  assert.equal(button(tree, "Open Ada"), undefined);
  button(tree, "Security & Devices").props.onPress();
  tree = f.render();
  button(tree, "Reset local encrypted data").props.onPress();
  tree = f.render();
  button(tree, "Confirm erase local encrypted data").props.onPress();
  await settle();
  assert.deepEqual(
    f.calls.find(([name]) => name === "reset"),
    ["reset", "account-a"],
  );
  f.dispose();
});
