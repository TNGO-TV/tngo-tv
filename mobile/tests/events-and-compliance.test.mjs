import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import { createEventPacketStore, packetAsEvent } from "../src/event-packet-storage.ts";
import { AppError } from "../src/contracts.ts";
import {
  calendarMonths,
  calendarDetailPath,
  calendarPath,
  eventDate,
  monthName,
  parseCalendar,
  parseEvent,
  validMonth,
} from "../src/public-content.ts";

// Execute production functions with controlled disk, network and React hooks. No
// native, authenticated-server or provider acceptance is implied by these fixtures.
async function loadFunctions(file, names, dependencies = {}) {
  const source = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements
    .filter((node) => ts.isFunctionDeclaration(node) && names.includes(node.name?.text))
    .map((node) => node.getFullText(ast).replace(/export function /, "function "))
    .join("\n");
  const key = `events_${crypto.randomUUID()}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}\nexport {${names.join(",")}};`,
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
        jsxFragmentFactory: "Fragment",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const { createAccountDeletionFlow, parseDeletionResult } = await loadFunctions(
  "account-compliance.tsx",
  ["createAccountDeletionFlow", "parseDeletionResult"],
);
const event = {
  id: "community-gathering",
  date: "2026-12-22",
  name: "Community gathering",
  location: "Town hall",
  discipline: "",
  image: null,
  link: null,
  organizer: "",
  organizerLogo: null,
  dates: "",
  level: "",
};
function memory(initial = null) {
  let value = initial;
  return {
    read: async () => value,
    write: async (next) => {
      value = next;
    },
    remove: async () => {
      value = null;
    },
  };
}

test("public logistics and My Events persist across instances with only allowlisted fields", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "tngo-events-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "events.json");
  const storage = {
    read: async () =>
      readFile(path, "utf8").catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      }),
    write: async (value) => writeFile(path, value),
    remove: async () => rm(path, { force: true }),
  };
  const first = createEventPacketStore(storage);
  const savedAt = await first.put(
    [{ ...event, privateMessages: ["not public"], stageGuide: "must not persist" }],
    0,
    "2026-12",
  );
  await first.save(event.id, true);
  const restarted = createEventPacketStore(storage);
  const month = await restarted.month("2026-12");
  assert.equal(month.savedAt, savedAt);
  assert.equal(month.events[0].name, event.name);
  assert.deepEqual(restarted.snapshot().saved, [event.id]);
  assert.deepEqual(
    Object.keys(month.events[0]).sort(),
    ["id", "date", "name", "location", "savedAt"].sort(),
  );
  assert.doesNotMatch(await storage.read(), /privateMessages|stageGuide|not public/);
  await restarted.save(event.id, false);
  assert.deepEqual(restarted.snapshot().saved, []);
  await restarted.clear();
  assert.equal(await storage.read(), null);
});

test("concurrent saves serialize and do not lose either selection", async () => {
  const store = createEventPacketStore(memory());
  await store.put([event, { ...event, id: "second" }], 0);
  await Promise.all([store.save(event.id, true), store.save("second", true)]);
  assert.deepEqual(store.snapshot().saved, [event.id, "second"]);
});

test("clearing invalidates older network responses before queued disk work finishes", async () => {
  const store = createEventPacketStore(memory());
  const revision = store.revision();
  await store.put([event], revision);
  const clear = store.clear();
  const late = store.put([event], revision);
  await Promise.all([clear, late]);
  assert.deepEqual(store.snapshot().packets, {});
  assert.deepEqual(store.snapshot().saved, []);
});

test("failed writes never claim a persisted save and later writes can recover", async () => {
  const backing = memory();
  let failing = true;
  const store = createEventPacketStore({
    ...backing,
    write: async (value) => {
      if (failing) throw Error("full");
      await backing.write(value);
    },
  });
  await assert.rejects(store.put([event], 0));
  assert.deepEqual(store.snapshot().packets, {});
  failing = false;
  await store.put([event], 0);
  failing = true;
  await assert.rejects(store.save(event.id, true));
  assert.deepEqual(store.snapshot().saved, []);
  failing = false;
  await store.save(event.id, true);
  assert.deepEqual(store.snapshot().saved, [event.id]);
});

test("corrupt and invalid cached records fail closed; clear recovers storage", async () => {
  for (const initial of [
    "{bad",
    JSON.stringify({
      version: 1,
      packets: { bad: { ...event, savedAt: "invalid" } },
      months: {},
      saved: [],
    }),
  ]) {
    const store = createEventPacketStore(memory(initial));
    await assert.rejects(store.load());
    await store.clear();
    await store.load();
    assert.deepEqual(store.snapshot().packets, {});
  }
  const store = createEventPacketStore(memory());
  await assert.rejects(store.save("missing", true));
  for (const invalid of [
    { ...event, id: "../bad" },
    { ...event, date: "2026-02-30" },
    { ...event, name: "x".repeat(301) },
  ]) {
    await assert.rejects(store.put([invalid], 0));
  }
});

test("empty published month replaces old rows; confirmed removal evicts all references", async () => {
  const store = createEventPacketStore(memory());
  await store.put([event], 0, "2026-12");
  await store.save(event.id, true);
  await store.put([], 0, "2026-12");
  assert.deepEqual((await store.month("2026-12")).events, []);
  await store.forget(event.id);
  assert.equal(await store.get(event.id), undefined);
  assert.deepEqual(store.snapshot().saved, []);
});

test("bounded cache retains explicitly saved events when newer rows arrive", async () => {
  const store = createEventPacketStore(memory());
  await store.put([event], 0);
  await store.save(event.id, true);
  await store.put(
    Array.from({ length: 505 }, (_, i) => ({ ...event, id: `entry-${i}` })),
    0,
  );
  assert.equal(Object.keys(store.snapshot().packets).length, 500);
  assert.ok(await store.get(event.id));
});

const h = (type, props, ...children) => ({ type, props: props ?? {}, children });
const nodes = (tree) =>
  !tree || typeof tree !== "object"
    ? []
    : Array.isArray(tree)
      ? tree.flatMap(nodes)
      : [tree, ...tree.children.flatMap(nodes)];
const words = (tree) =>
  nodes(tree)
    .flatMap((node) => node.children.filter((value) => typeof value === "string"))
    .join(" ");
async function calendarHarness(store, request) {
  let loader,
    resource = {};
  const components = await loadFunctions(
    "calendar-screens.tsx",
    ["CacheStatus", "CalendarScreen", "EventDetail", "isOutage"],
    {
      h,
      Fragment: "Fragment",
      View: "View",
      Copy: "Copy",
      Action: "Action",
      Pressable: "Pressable",
      Picture: "Picture",
      MonthTabs: "MonthTabs",
      EventRows: "EventRows",
      Series: "Series",
      PublicStatus: "PublicStatus",
      TngoEventsIcon: "EventsIcon",
      TngoOfflineSavedIcon: "OfflineIcon",
      TngoStageGuideIcon: "ScheduleIcon",
      palette: { light: { page: "#F6F7F4", text: "#111412", panel: "#FFFFFF" } },
      colors: { accent: "#C5DA20" },
      useState: (value) => [value, () => {}],
      useRef: (value) => ({ current: value }),
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useSavedEvents: () => ({ cache: store.snapshot(), error: false }),
      usePublicResource: (fn) => {
        loader = fn;
        return resource;
      },
      eventPacketStore: store,
      packetAsEvent,
      calendarDetailPath,
      calendarMonths,
      calendarPath,
      eventDate,
      monthName,
      parseCalendar,
      parseEvent,
      validMonth,
      AppError,
    },
  );
  return {
    ...components,
    render(detail = false, month = "2026-12") {
      return detail
        ? components.EventDetail({
            api: { request },
            id: event.id,
            width: 350,
            back() {},
            openLink() {},
            footer: null,
          })
        : components.CalendarScreen({
            api: { request },
            month: month ?? undefined,
            onMonth() {},
            openEvent() {},
            footer: null,
          });
    },
    load: (signal = new AbortController().signal) => loader(signal),
    show: (next) => {
      resource = next;
    },
  };
}

async function oldCache() {
  const savedAt = "2025-01-01T12:00:00.000Z";
  const store = createEventPacketStore(
    memory(
      JSON.stringify({
        version: 1,
        packets: { [event.id]: { ...event, savedAt } },
        months: { "2026-12": { ids: [event.id], savedAt } },
        saved: [event.id],
      }),
    ),
  );
  await store.load();
  return { store, savedAt };
}

test("cached list and detail render immediately as stale while requests are unresolved", async () => {
  for (const detail of [false, true]) {
    const { store, savedAt } = await oldCache();
    const ui = await calendarHarness(store, () => new Promise(() => {}));
    const tree = ui.render(detail);
    const status = nodes(tree).find((node) => node.type === ui.CacheStatus);
    assert.equal(status.props.offline, true);
    assert.equal(status.props.savedAt, savedAt);
    const statusTree = ui.CacheStatus(status.props);
    assert.match(words(statusTree), /Offline copy · may be out of date/);
    assert.match(words(statusTree), /Saved/);
    assert.match(words(statusTree), /not a live safety service/);
    assert.equal(nodes(statusTree).filter((node) => node.type === "OfflineIcon").length, 1);
    const icon = nodes(tree).find((node) => node.type === (detail ? "ScheduleIcon" : "EventsIcon"));
    assert.equal(icon.props.color, "#111412");
    assert.equal(icon.props.accessibilityLabel, undefined); // Adjacent visible text names the content.
    if (detail) assert.match(words(tree), /Saving does not register you/);
  }
});

test("failed refresh retains original cache time, successful refresh alone marks response current", async () => {
  for (const detail of [false, true]) {
    const { store, savedAt } = await oldCache();
    let online = false;
    const ui = await calendarHarness(store, async () => {
      if (!online) throw new AppError("UNAVAILABLE");
      return detail ? event : [event];
    });
    ui.render(detail);
    const stale = await ui.load();
    assert.equal(stale.offline, true);
    assert.equal(stale.savedAt, savedAt);
    online = true;
    const fresh = await ui.load();
    assert.equal(fresh.offline, false);
    assert.equal(fresh.persisted, true);
    assert.notEqual(fresh.savedAt, savedAt);
    assert.match(words(ui.CacheStatus(fresh)), /Up to date/);
    assert.doesNotMatch(words(ui.CacheStatus(fresh)), /Offline copy/);
  }
});

test("Events opens on the month of the next event, and a chosen month wins", async () => {
  const ui = await calendarHarness(createEventPacketStore(memory()), async () => [event]);
  // The harness answers every read alike: the next event, and that month's page.
  const next = [{ ...event, date: "2027-01-08" }];
  ui.show({ data: Object.assign(next, { events: next }) });
  const month = (tree) => nodes(tree).find((node) => node.type === "MonthTabs").props.selected;
  assert.equal(month(ui.render(false, null)), "2027-01");
  assert.equal(month(ui.render()), "2026-12");
});

test("Series groups every listed event under its organizer", async () => {
  const { groupBySeries } = await loadFunctions("calendar-screens.tsx", ["groupBySeries"]);
  const groups = groupBySeries([
    { ...event, id: "one", organizer: "Precision Rifle Series" },
    { ...event, id: "two", organizer: "IDPA" },
    { ...event, id: "three", organizer: "Precision Rifle Series" },
    { ...event, id: "none", organizer: "" },
  ]);
  assert.deepEqual(
    groups.map(([name, events]) => [name, events.map(({ id }) => id)]),
    [
      ["IDPA", ["two"]],
      ["Precision Rifle Series", ["one", "three"]],
    ],
  );
});

test("revocation, malformed responses and cancellation cannot be disguised as an offline success", async () => {
  for (const detail of [false, true]) {
    for (const code of ["FORBIDDEN", "INVALID_RESPONSE", "CANCELLED"]) {
      const { store } = await oldCache();
      const ui = await calendarHarness(store, async () => {
        throw new AppError(code);
      });
      ui.render(detail);
      await assert.rejects(ui.load(), (error) => error.code === code);
      ui.show({ error: new AppError(code) });
      assert.equal(
        nodes(ui.render(detail)).some((node) => node.type === ui.CacheStatus),
        false,
      );
    }
  }
  const { store } = await oldCache();
  const ui = await calendarHarness(store, async () => {
    throw new AppError("NOT_FOUND");
  });
  ui.render(true);
  await assert.rejects(ui.load(), (error) => error.code === "NOT_FOUND");
  assert.equal(await store.get(event.id), undefined);
  assert.deepEqual(store.snapshot().saved, []);
});

test("network success with a disk failure reports current data without claiming offline availability", async () => {
  const store = createEventPacketStore({
    ...memory(),
    write: async () => {
      throw Error("full");
    },
  });
  const ui = await calendarHarness(store, async () => event);
  ui.render(true);
  const result = await ui.load();
  assert.equal(result.offline, false);
  assert.equal(result.persisted, false);
  const status = ui.CacheStatus(result);
  assert.match(words(status), /Could not save an offline copy/);
  assert.equal(
    nodes(status).some((node) => node.type === "OfflineIcon"),
    false,
  );
  ui.show({ data: result });
  assert.equal(
    nodes(ui.render(true)).find((node) => node.props.label === "Save to My Events").props.disabled,
    true,
  );
});

const confirmed = { deleted: true, purgeAfter: "2027-01-18T00:00:00Z" };
function deletion(result = confirmed) {
  const calls = [];
  const flow = createAccountDeletionFlow(
    {
      requestDeletion: async () => {
        calls.push("request");
        return result;
      },
      clearLocalData: async () => {
        calls.push("keys");
      },
    },
    async () => {
      calls.push("signOut");
    },
    async () => {
      calls.push("events");
    },
  );
  return { flow, calls };
}

test("deletion requires begin plus exact DELETE; cancel and rapid repeats cannot submit", async () => {
  const { flow, calls } = deletion();
  await flow.confirm("DELETE");
  flow.begin();
  for (const text of ["delete", " DELETE", "DELETE ", ""]) await flow.confirm(text);
  assert.deepEqual(calls, []);
  flow.cancel();
  await flow.confirm("DELETE");
  assert.deepEqual(calls, []);
  flow.begin();
  await Promise.all([flow.confirm("DELETE"), flow.confirm("DELETE")]);
  assert.deepEqual(calls, ["request", "events", "keys", "signOut"]);
  assert.equal(flow.phase(), "done");
});

test("pending and invalid deletion responses never wipe data or sign out", async () => {
  const { flow, calls } = deletion({
    deleted: false,
    pending: true,
    purgeAfter: confirmed.purgeAfter,
  });
  flow.begin();
  await flow.confirm("DELETE");
  assert.equal(flow.phase(), "pending");
  assert.deepEqual(calls, ["request"]);
  for (const result of [
    null,
    {},
    { deleted: true },
    { deleted: "true", purgeAfter: confirmed.purgeAfter },
    { ...confirmed, pending: true },
    { ...confirmed, deleted: false },
    { ...confirmed, purgeAfter: "invalid" },
  ]) {
    const attempt = deletion(result);
    attempt.flow.begin();
    await assert.rejects(attempt.flow.confirm("DELETE"));
    assert.deepEqual(attempt.calls, ["request"]);
    assert.equal(attempt.flow.phase(), "idle");
    assert.throws(() => parseDeletionResult(result));
  }
});

test("endpoint failure resets confirmation without touching local data", async () => {
  let changes = 0;
  const flow = createAccountDeletionFlow(
    {
      requestDeletion: async () => {
        throw Error("offline");
      },
      clearLocalData: async () => {
        changes++;
      },
    },
    async () => {
      changes++;
    },
    async () => {
      changes++;
    },
  );
  flow.begin();
  await assert.rejects(flow.confirm("DELETE"));
  assert.equal(flow.phase(), "idle");
  assert.equal(changes, 0);
});

test("cleanup failures remain retryable, attempt every cleanup and never repeat deletion", async () => {
  for (const failingPart of ["events", "keys", "signOut"]) {
    let fail = true;
    const calls = [];
    const cleanup = (name) => async () => {
      calls.push(name);
      if (fail && name === failingPart) throw Error("unavailable");
    };
    const flow = createAccountDeletionFlow(
      {
        requestDeletion: async () => {
          calls.push("request");
          return confirmed;
        },
        clearLocalData: cleanup("keys"),
      },
      cleanup("signOut"),
      cleanup("events"),
    );
    await flow.retryCleanup();
    assert.deepEqual(calls, []);
    flow.begin();
    await assert.rejects(flow.confirm("DELETE"));
    assert.deepEqual(calls, ["request", "events", "keys", "signOut"]);
    assert.equal(flow.phase(), "cleanup");
    fail = false;
    await Promise.all([flow.retryCleanup(), flow.retryCleanup()]);
    assert.deepEqual(calls, ["request", "events", "keys", "signOut", "events", "keys", "signOut"]);
    assert.equal(flow.phase(), "done");
  }
});

test("leaving the account before a delayed response prevents cleanup of a later session", async () => {
  let respond,
    changes = 0;
  const flow = createAccountDeletionFlow(
    {
      requestDeletion: () =>
        new Promise((resolve) => {
          respond = resolve;
        }),
      clearLocalData: async () => {
        changes++;
      },
    },
    async () => {
      changes++;
    },
    async () => {
      changes++;
    },
  );
  flow.begin();
  const pending = flow.confirm("DELETE");
  flow.invalidate();
  respond(confirmed);
  await pending;
  assert.equal(changes, 0);
  assert.equal(flow.phase(), "idle");
});

test("leaving during account-scoped cleanup prevents a late sign-out", async () => {
  let release;
  const started = new Promise((resolve) => {
    release = resolve;
  });
  let cleanupStarted,
    signedOut = false;
  const ready = new Promise((resolve) => {
    cleanupStarted = resolve;
  });
  const flow = createAccountDeletionFlow(
    {
      requestDeletion: async () => confirmed,
      clearLocalData: async () => {
        cleanupStarted();
        await started;
      },
    },
    async () => {
      signedOut = true;
    },
    async () => {},
  );
  flow.begin();
  const pending = flow.confirm("DELETE");
  await ready;
  flow.invalidate();
  release();
  await pending;
  assert.equal(signedOut, false);
});

async function accountRouteHarness() {
  let mode = "light",
    accountId = "user_a",
    deletionReady = true;
  const opened = [],
    signedOut = [],
    requests = [],
    clearedE2ee = [];
  const signOut = async () => {
    signedOut.push(accountId);
  };
  const names = ["Home", "Feed", "Watch", "Store", "Events"];
  const { Page } = await loadFunctions("App.tsx", ["Page"], {
    h,
    Fragment: "Fragment",
    View: "View",
    SafeAreaView: "SafeAreaView",
    ScrollView: "ScrollView",
    Pressable: "Pressable",
    Copy: "Copy",
    Chip: "Chip",
    Action: "Action",
    Mark: "Mark",
    FoundationIcon: "FoundationIcon",
    HeaderMessages: "HeaderMessages",
    TngoSearchIcon: "SearchIcon",
    TngoAlertsIcon: "AlertsIcon",
    AccountComplianceSection: "AccountComplianceSection",
    parseDeletionResult: (v) => v,
    clearAccountChat: async (id) => {
      clearedE2ee.push(id);
    },
    ThemeModeContext: { Provider: "ThemeProvider" },
    useThemeMode: () => mode,
    useState: (value) => [value, () => {}],
    useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    triggerDeletionReady: () => deletionReady,
    palette: { light: { page: "#F6F7F4" }, dark: { page: "#0B0D0C" } },
    colors: { cinema: "#0B0D0C", accent: "#C6D92C", navIdle: "#9BA59E", text: "#F4F5EF" },
    tabs: names,
    tabIcons: Object.fromEntries(names.map((name) => [name, `${name}Icon`])),
    tabRoutes: {
      Home: "Home",
      Feed: "SocialFeed",
      Watch: "Watch",
      Store: "Store",
      Events: "Calendar",
    },
    SITE: "https://tngo.tv",
    Footer: "Footer",
    openInApp: () => {},
    publicHref: (value) => value,
    academyChannels: [],
    newsSections: [],
    Linking: {
      openURL: async (url) => {
        opened.push(url);
      },
    },
  });
  const base = {
    route: { name: "Account" },
    navigation: { canGoBack: () => true, navigate() {}, goBack() {} },
    api: {
      request: async (path, validate, options) => {
        requests.push({ path, options });
        return validate({ deleted: true, purgeAfter: "2027-02-01T00:00:00Z" });
      },
    },
    width: 390,
    signedIn: true,
    authReady: true,
    signOut,
    preference: "system",
    preferenceReady: true,
    preferenceError: false,
    changePreference() {},
  };
  return {
    opened,
    signedOut,
    requests,
    clearedE2ee,
    signOut,
    setMode: (value) => {
      mode = value;
    },
    setAccount: (value) => {
      accountId = value;
    },
    setDeletionReady: (value) => {
      deletionReady = value;
    },
    render: (props = {}) =>
      Page({ ...base, userId: accountId ? `trigger:${accountId}` : undefined, ...props }),
  };
}
function pathTo(tree, target, path = []) {
  if (!tree || typeof tree !== "object") return undefined;
  if (Array.isArray(tree)) {
    for (const child of tree) {
      const found = pathTo(child, target, path);
      if (found) return found;
    }
    return undefined;
  }
  const next = [...path, tree];
  if (tree === target) return next;
  for (const child of tree.children) {
    const found = pathTo(child, target, next);
    if (found) return found;
  }
  return undefined;
}
const complianceMount = (tree) => {
  const matches = nodes(tree).filter((node) => node.type === "AccountComplianceSection");
  assert.equal(matches.length, 1);
  return matches[0];
};

test("Account route mounts compliance in its resolved theme and wires native deletion plus E2EE wipe when signed in", async () => {
  const ui = await accountRouteHarness();
  for (const mode of ["light", "dark"]) {
    ui.setMode(mode);
    const tree = ui.render();
    const section = complianceMount(tree);
    assert.equal(section.props.appearance, mode);
    const providers = pathTo(tree, section).filter((node) => node.type === "ThemeProvider");
    assert.equal(providers.at(-1).props.value, mode);
    assert.equal(section.props.signOut, ui.signOut);
    assert.ok(section.props.deletion);
    const res = await section.props.deletion.requestDeletion();
    assert.equal(res.deleted, true);
    assert.equal(ui.requests.at(-1).path, "/api/account/delete");
    assert.deepEqual(ui.requests.at(-1).options.body, { confirm: "DELETE" });
    await section.props.deletion.clearLocalData();
    assert.equal(ui.clearedE2ee.at(-1), "trigger:user_a");
    section.props.openLink("/social/security");
    assert.equal(ui.opened.at(-1), "https://tngo.tv/social/security");
    await section.props.signOut();
    assert.equal(ui.signedOut.at(-1), "user_a");
  }
});

test("Account compliance key follows Trigger identity, remounting across accounts but not appearance edits", async () => {
  const ui = await accountRouteHarness();
  const first = complianceMount(ui.render());
  assert.equal(first.props.key, "trigger:user_a");
  const edited = complianceMount(ui.render({ preference: "dark" }));
  assert.equal(edited.props.key, first.props.key);
  ui.setAccount("user_b");
  const second = complianceMount(ui.render());
  assert.equal(second.props.key, "trigger:user_b");
  assert.notEqual(second.props.key, first.props.key); // React replaces keyed component state.
  const signedOut = complianceMount(ui.render({ signedIn: false }));
  assert.equal(signedOut.props.key, "signed-out");
  assert.equal(signedOut.props.deletion, undefined);
  assert.notEqual(signedOut.props.key, second.props.key);
});

test("unconfigured and signed-out Account mounts never expose deletion", async () => {
  const ui = await accountRouteHarness();
  for (const props of [
    { signedIn: false, authReady: false },
    { signedIn: false, authReady: true },
  ]) {
    assert.equal(complianceMount(ui.render(props)).props.key, "signed-out");
  }
  ui.setDeletionReady(false);
  assert.equal(complianceMount(ui.render()).props.deletion, undefined);
  assert.equal(ui.requests.length, 0);
  ui.setAccount(undefined);
  assert.equal(complianceMount(ui.render()).props.key, "account-loading");
  ui.setAccount("user_ready");
  assert.equal(complianceMount(ui.render()).props.key, "trigger:user_ready");
});

test("SignedApp keeps the Trigger identity remount boundary and the actual Trigger sign-out callback", async () => {
  let userId = "trigger:user_a";
  const calls = [];
  const triggerSignOut = async () => {
    calls.push(userId);
  };
  const { SignedApp } = await loadFunctions("App.tsx", ["SignedApp"], {
    h,
    PhoneApp: "PhoneApp",
    useCallback: (fn) => fn,
    useTriggerAuth: () => ({
      userId,
      isSignedIn: !!userId,
      getToken: async () => null,
      signOut: triggerSignOut,
    }),
  });
  const first = SignedApp();
  assert.equal(first.props.key, "trigger:user_a");
  await first.props.signOut();
  assert.deepEqual(calls, ["trigger:user_a"]);
  userId = "trigger:user_b";
  const second = SignedApp();
  assert.equal(second.props.key, "trigger:user_b");
  assert.notEqual(first.props.key, second.props.key);
  userId = null;
  assert.equal(SignedApp().props.key, "signed-out");
});

test("signed-out Account compliance offers website fallback without creating a deletion capability", async () => {
  const ui = await accountRouteHarness();
  const section = complianceMount(ui.render({ signedIn: false }));
  const { AccountComplianceSection } = await loadFunctions(
    "account-compliance.tsx",
    ["AccountComplianceSection"],
    {
      h,
      Fragment: "Fragment",
      View: "View",
      Copy: "Copy",
      Action: "Action",
      palette: { light: { page: "#F6F7F4" } },
      accountPolicyLinks: [],
      useState: (value) => [typeof value === "function" ? value() : value, () => {}],
      useEffect() {},
      createAccountDeletionFlow: () => {
        throw Error("No deletion capability may be created");
      },
    },
  );
  const tree = AccountComplianceSection(section.props);
  assert.match(words(tree), /You can’t delete your account in the app right now/);
  assert.match(words(tree), /Open your account on the website/);
  assert.match(words(tree), /18 and over/);
  const fallback = nodes(tree).find((node) => node.props.label === "Open account on website");
  assert.ok(fallback);
  fallback.props.onPress();
  assert.deepEqual(ui.opened, ["https://tngo.tv/account"]);
  assert.deepEqual(ui.signedOut, []);
});
