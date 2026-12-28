/** Social chat in the app: the real screens, storage, chat logic and encryption
 * core against the real server code. Only the phone itself is stood in for. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { chatFixture, exchange } from "./support/chat-fixture.mjs";

const root = fileURLToPath(new URL("../mobile/", import.meta.url));
const packages = fileURLToPath(new URL("../node_modules/", import.meta.url));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const HOST = [
  "View",
  "Text",
  "Pressable",
  "ScrollView",
  "TextInput",
  "Modal",
  "ActivityIndicator",
  "Image",
];
/** What the phone provides. `phone` is the one this copy of the app runs on. */
const mocks = {
  "react-native": `
    import React from "react";
    ${HOST.map((name) => `export const ${name} = "${name}";`).join("\n")}
    export const FlatList = (p) => React.createElement("FlatList", { accessibilityLabel: p.accessibilityLabel, inverted: p.inverted },
      ...(p.data.length ? p.data.map((item, index) => React.createElement(React.Fragment, { key: p.keyExtractor(item) }, p.renderItem({ item, index }))) : [React.createElement(React.Fragment, { key: "empty" }, p.ListEmptyComponent)]),
      p.ListFooterComponent);
    export const Platform = { OS: phone.os, constants: { Model: "Pixel 9" }, select: (o) => o[phone.os] ?? o.default };
    export const AppState = { currentState: "active", addEventListener: () => ({ remove() {} }) };
    export const Keyboard = { addListener: () => ({ remove() {} }) };
    export const Linking = { openURL: async (url) => { phone.opened.push(url); } };
    export const Alert = { alert: (title, text, buttons) => { phone.asked.push(title); void buttons.at(-1).onPress(); } };
    export const StyleSheet = { create: (s) => s };`,
  "@react-navigation/native": `import React from "react"; export const useFocusEffect = (effect) => React.useEffect(effect, [effect]); export const useIsFocused = () => true;`,
  "posthog-react-native": `import React from "react"; export const PostHogMaskView = (p) => React.createElement("View", { hidden: "from analytics" }, p.children);`,
  "react-native-safe-area-context": `export const useSafeAreaInsets = () => ({ top: 24, bottom: 48, left: 0, right: 0 });`,
  "expo-crypto": `import { randomBytes, randomUUID as id } from "node:crypto"; export const getRandomBytes = (n) => new Uint8Array(randomBytes(n)); export const randomUUID = id;
    export const { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } = phone.aes;`,
  "expo-secure-store": `const { keys, options } = phone;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItemAsync = async (k, o) => { options.push(o); return keys.get(k) ?? null; };
    export const setItemAsync = async (k, v, o) => { options.push(o); keys.set(k, v); };
    export const deleteItemAsync = async (k) => { keys.delete(k); };`,
  "expo-sqlite": `export const defaultDatabaseDirectory = phone.folder;
    export const openDatabaseAsync = (name) => phone.database(name);
    export const deleteDatabaseAsync = async (name) => phone.remove(name);`,
  "expo-file-system": `export class File { constructor(folder, name) { this.name = name; } get exists() { return phone.has(this.name); } }`,
  "tngo-chat-core": `export const exchange = (input) => phone.core(input);`,
  foundations: `import React from "react"; export const Copy = (p) => React.createElement("Text", p, p.children);`,
  "tngo-icons": `export const TngoE2eeLockIcon = () => null, TngoDisappearingTimerIcon = () => null;`,
  "trigger-auth": `export const useTriggerAuth = () => phone.auth;`,
  "social-screens": `import React from "react"; export const ReportButton = () => React.createElement("Pressable", { accessibilityLabel: "Report" }); export const SocialStatus = () => null;`,
};
let code;
/** A fresh copy of the app's code, as after closing and opening the app. */
async function openApp(phone) {
  code ??= (
    await build({
      stdin: {
        contents: `
          export * from "./src/messages-screen.tsx";
          export * from "./src/security-explainer-screen.tsx";
          export * from "./src/chat-session.ts";
          export * from "./src/chat-storage.ts";
        `,
        resolveDir: root,
      },
      bundle: true,
      platform: "node",
      format: "esm",
      write: false,
      jsx: "automatic",
      banner: { js: "const phone = globalThis.__phone;" },
      // The app's own packages when they are installed, otherwise the website's.
      nodePaths: [packages],
      plugins: [
        {
          name: "phone",
          setup(b) {
            b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, (args) => ({
              path: pathToFileURL(
                packages + "react/" + (args.path === "react" ? "index" : "jsx-runtime") + ".js",
              ).href,
              external: true,
            }));
            b.onResolve({ filter: /.*/ }, (args) => {
              const name = Object.keys(mocks).find(
                (key) => args.path === key || args.path.includes("/" + key),
              );
              return name && { path: name, namespace: "phone" };
            });
            b.onLoad({ filter: /.*/, namespace: "phone" }, (args) => ({
              contents: mocks[args.path],
              resolveDir: root,
            }));
          },
        },
      ],
    })
  ).outputFiles[0].text;
  globalThis.__phone = phone;
  return import(
    "data:text/javascript;base64," +
      Buffer.from(code + `\n//# sourceURL=app-${Math.random()}.mjs`).toString("base64")
  );
}
/** The phone's own AES-GCM, as expo-crypto offers it. */
const aes = {
  AESEncryptionKey: { import: async (hex) => Buffer.from(hex, "hex") },
  AESSealedData: { fromCombined: (bytes) => Buffer.from(bytes) },
  async aesEncryptAsync(value, key, { additionalData }) {
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(additionalData);
    const sealed = Buffer.concat([
      nonce,
      cipher.update(value),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    return { combined: async () => new Uint8Array(sealed) };
  },
  async aesDecryptAsync(sealed, key, { additionalData }) {
    const open = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12)).setAAD(
      additionalData,
    );
    open.setAuthTag(sealed.subarray(-16));
    return new Uint8Array(Buffer.concat([open.update(sealed.subarray(12, -16)), open.final()]));
  },
};
function createPhone(t, os = "android") {
  const folder = mkdtempSync(join(tmpdir(), "tngo-phone-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const phone = {
    os,
    folder,
    keys: new Map(),
    options: [],
    opened: [],
    asked: [],
    aes,
    core: async (input) => exchange(input),
    failAfter: null,
    has: (name) => existsSync(join(folder, name)),
    remove: (name) => rmSync(join(folder, name)),
    file: (name) => readFileSync(join(folder, name)),
    async database(name) {
      const db = new DatabaseSync(join(folder, name));
      return {
        execAsync: async (sql) => db.exec(sql),
        async runAsync(sql, params) {
          if (phone.failAfter !== null && phone.failAfter-- <= 0) throw new Error("disk full");
          db.prepare(sql).run(...params);
        },
        getFirstAsync: async (sql, params) => db.prepare(sql).get(...params) ?? null,
        async withTransactionAsync(task) {
          db.exec("BEGIN");
          try {
            await task();
            db.exec("COMMIT");
          } catch (error) {
            db.exec("ROLLBACK");
            throw error;
          }
        },
        closeAsync: async () => db.close(),
      };
    },
  };
  return phone;
}

const plain = (node) =>
  Array.isArray(node)
    ? node.map(plain).join("")
    : typeof node === "string"
      ? node
      : plain(node?.children ?? []);
/** Shows Messages on a phone, the way App.tsx does. */
async function person(t, f, id, phone = createPhone(t)) {
  phone.auth = { userId: "account-" + id, getToken: async () => "token-" + id };
  const app = await openApp(phone);
  const net = { offline: false, requests: [] };
  const api = {
    calls: [],
    async request(path, parse, options) {
      if (path === "/api/social/messages")
        return parse({
          contacts: ["ana", "ben", "cat"]
            .filter((other) => other !== id)
            .map((other) => ({ id: other, name: other, type: "viewer" })),
        });
      api.calls.push({ path, body: options.body });
      return parse({ id: "report", ok: true });
    },
  };
  let view,
    route = {};
  const element = () =>
    React.createElement(app.MessagesScreen, {
      api,
      ...route,
      open: (target, sharedFlareId) => go({ target, sharedFlareId }),
      back: () => go({}),
      profile: (who) => (route.profile = who),
      flare: (flare) => phone.opened.push(flare),
    });
  const serve = () => {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://tngo.tv/api/social/chat");
      const who = init.headers.Authorization.replace("Bearer token-", "");
      if (net.offline || people.get(who)?.net.offline) throw new TypeError("no connection");
      if (init.method === "GET")
        return Response.json({ enabled: true, accountId: "account-" + who, profileId: who });
      try {
        return Response.json(
          await f.server.handleChatCommand(who, JSON.parse(init.body), f.namespace),
        );
      } catch (error) {
        return Response.json({ error: error.message }, { status: error.status ?? 500 });
      }
    };
  };
  serve();
  const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 30))));
  function go(next) {
    route = next;
    // Every chat is its own screen in the app's navigation.
    view?.update(React.createElement(React.Fragment, { key: next.target ?? "list" }, element()));
  }
  await act(async () => {
    view = TestRenderer.create(React.createElement(React.Fragment, { key: "list" }, element()));
  });
  t.after(() => act(() => view.unmount()));
  const me = {
    app,
    api,
    net,
    phone,
    view,
    screen: () => plain(view.toJSON()),
    /** By what a screen reader says: the label, or an empty box's placeholder. */
    find: (label) =>
      view.root.findAll(
        ({ type, props }) =>
          typeof type === "string" &&
          (props.accessibilityLabel ?? (props.value === "" ? props.placeholder : undefined)) ===
            label,
      )[0],
    async until(check, what) {
      const wanted = typeof check === "string" ? () => me.screen().includes(check) : check;
      const end = Date.now() + 20_000;
      while (!wanted()) {
        if (Date.now() > end) throw new Error(`${id} never saw: ${what ?? check}\n${me.screen()}`);
        await settle();
      }
    },
    async sync() {
      await act(() => app.chat.sync());
      await settle();
    },
    async press(label) {
      await me.until(() => me.find(label) && !me.find(label).props.disabled, "button " + label);
      await act(async () => void me.find(label).props.onPress());
      await settle();
    },
    async write(text) {
      // An iPhone reads label and placeholder of an empty box, so only one may be set.
      assert.equal(me.find("Message").props.accessibilityLabel, undefined);
      await act(async () => me.find("Message").props.onChangeText(text));
      assert.equal(me.find("Message").props.accessibilityLabel, "Message");
      await me.press("Send");
    },
    open: (target) => act(async () => go({ target })),
    async close() {
      await act(async () => view.unmount());
      app.chat.leave();
    },
  };
  people.set(id, me);
  return me;
}
const people = new Map();

test("two people chat in the app, compare codes, report, and end it", async (t) => {
  const f = await chatFixture(t);
  const ana = await person(t, f, "ana");
  await ana.until("Your chats will appear here");
  await ana.press("New chat");
  await ana.press("ben");
  await ana.until("Messages here are sealed on your phone");
  await ana.write("Hello from the app");
  await ana.until("Sends when ben opens Messages");

  const ben = await person(t, f, "ben");
  await ben.until("Security and devices");
  await ben.sync();
  await ana.sync();
  await ana.sync();
  await ben.sync();
  await ben.until("Hello from the app");
  await ben.press("ana. 1 unread. Hello from the app");
  await ben.until("End-to-end encrypted");
  await ben.write("Hello back");
  await ana.sync();
  await ana.until("Hello back");
  await ana.sync();
  await ana.until("Delivered");
  assert.ok(!f.seen.join().includes("Hello from the app"), "the server never sees the words");
  assert.ok(!f.seen.join().includes("Hello back"));

  await ana.press("Details");
  await ana.press("Compare safety code with ben");
  await ben.press("Details");
  await ben.press("Compare safety code with ana");
  const digits = (who) =>
    who
      .screen()
      .match(/(?:\d{5} ?){12}/)[0]
      .trim();
  assert.equal(digits(ana), digits(ben));
  await ana.press("They match");
  await ana.until("Verified");

  await ben.press("Close ana");
  await ben.press("Report message");
  assert.equal(ben.find("Send report").props.disabled, true, "nothing is shared without a yes");
  const consent = ben.view.root.findAll((n) => n.props.accessibilityRole === "checkbox")[0];
  await act(async () => consent.props.onPress());
  await ben.press("Send report");
  await ben.until("Reported. Thank you");
  assert.deepEqual(
    ben.api.calls.map(({ path, body }) => [path, body.targetId, body.excerpt, body.consent]),
    [["/api/social/reports", "ana", "Hello from the app", true]],
  );

  await ana.press("Delete chat");
  assert.deepEqual(ana.phone.asked, ["Delete chat?"]);
  await ben.sync();
  await ben.until("This chat has ended");
});

test("messages survive closing the app and losing the connection, and stay sealed on the phone", async (t) => {
  const f = await chatFixture(t);
  const phone = createPhone(t, "ios");
  let ana = await person(t, f, "ana", phone);
  const ben = await person(t, f, "ben");
  await ben.until("Security and devices");
  await ana.press("New chat");
  await ana.press("ben");
  await ana.write("Before the tunnel");
  await ana.sync();
  await ben.sync();
  await ben.until("Before the tunnel");

  ana.net.offline = true;
  await ana.write("Inside the tunnel");
  await ana.until("You're offline");
  await ana.close();
  ana = await person(t, f, "ana", phone);
  await ana.press("ben. Inside the tunnel");
  await ana.until("Before the tunnel");
  await ana.sync();
  await ben.sync();
  await ben.until("Inside the tunnel");

  const [file] = [...phone.keys.keys()].map((name) => name + ".db");
  const stored = phone.file(file);
  for (const text of ["tunnel", "Direct chat", "members", "delivered"])
    assert.equal(stored.includes(text), false, text + " is readable on the phone");
  assert.ok(
    phone.options.every((o) => o.keychainAccessible === 1),
    "keys stay on this phone",
  );

  // The files alone, as on a new phone restored from a backup, open nothing.
  await ana.close();
  const kept = new Map(phone.keys);
  phone.keys.clear();
  ana = await person(t, f, "ana", phone);
  await ana.until("can't be opened");
  await ana.close();
  for (const [name, value] of kept) phone.keys.set(name, value);
  ana = await person(t, f, "ana", phone);
  await ana.until("Inside the tunnel");

  await ana.app.clearAccountChat("account-ana");
  assert.equal(phone.keys.size, 0);
  assert.equal(phone.has(file), false, "signing out removes the messages");
});

test("a step the phone couldn't finish storing leaves everything as it was", async (t) => {
  const phone = createPhone(t);
  phone.auth = {};
  const app = await openApp(phone);
  let store = await app.openAppChat("account-ana");
  const bytes = (text) => new TextEncoder().encode(text);
  await store.commit(
    new Map([
      ["a", bytes("one")],
      ["b", bytes("one")],
    ]),
  );
  phone.failAfter = 1;
  await assert.rejects(
    store.commit(
      new Map([
        ["a", bytes("two")],
        ["b", bytes("two")],
      ]),
    ),
    {
      code: "CHAT_STORAGE_UNAVAILABLE",
    },
  );
  assert.deepEqual(await store.read("a"), bytes("one"));
  // Storing what is already there writes nothing, so it can't fail either.
  phone.failAfter = 0;
  await store.commit(new Map([["a", bytes("one")]]));
  phone.failAfter = null;
  const reopen = async () => {
    store.close();
    await assert.rejects(store.read("a"), { code: "CHAT_CLOSED" });
    store = await app.openAppChat("account-ana");
  };
  await reopen();
  assert.deepEqual(await store.read("a"), bytes("one"));
  assert.deepEqual(await store.read("b"), bytes("one"));
  await store.commit(new Map([["a", null]]));
  assert.equal(await store.read("a"), null);
  await store.commit(new Map([["a", bytes("one")]]));
  await reopen();

  // A value moved to another name or account doesn't open.
  const db = new DatabaseSync(join(phone.folder, [...phone.keys.keys()][0] + ".db"));
  db.exec("UPDATE chat SET value = (SELECT value FROM chat WHERE name = 'a') WHERE name = 'b'");
  db.close();
  await assert.rejects(store.read("b"), { code: "CHAT_STORAGE_INVALID" });
  assert.equal(await app.hasAppChat("account-ana"), true);
  assert.equal(await app.hasAppChat("account-ben"), false);
  await app.eraseAppChat("account-ana");
  assert.equal(await app.hasAppChat("account-ana"), false);
});

test("groups, event rooms, a shared Flare and switching this phone off", async (t) => {
  const f = await chatFixture(t);
  const ana = await person(t, f, "ana"),
    ben = await person(t, f, "ben");
  await ben.until("Security and devices");
  await ana.press("New group");
  await act(async () => ana.find("Group name").props.onChangeText("Range crew"));
  await ana.press("ben");
  await ana.press("Create group");
  await ana.until("2 members");
  await ana.write("Saturday at nine?\nhttps://tngo.tv/social/flares/flare_1");
  await ana.sync();
  await ben.sync();
  await ben.until("Range crew");
  await ben.press("Range crew. 1 unread. Saturday at nine?\nhttps://tngo.tv/social/flares/flare_1");
  await ben.until("Open Flare");
  const link = ben.view.root.findAll(
    (n) => n.type === "Text" && n.props.accessibilityRole === "link",
  )[0];
  await act(async () => link.props.onPress());
  assert.deepEqual(ben.phone.opened, ["flare_1"]);

  await act(async () => ben.app.chat.sync());
  await ben.open(undefined);
  const rooms = ben.view.root.findAll((n) => n.props.accessibilityRole === "tab")[1];
  await act(async () => rooms.props.onPress());
  await ben.press("Open the room for Expo");
  await ben.until("Public room, any member can join");

  await ben.open(undefined);
  await ben.press("Security and devices");
  await ben.until("TNGO app on Pixel 9");
  await ben.press("Switch off TNGO app on Pixel 9");
  await ben.until("Messages is switched off on this phone");
  await ben.press("Erase and start again");
  await ben.press("Close Security and devices");
  await ben.until("New group");
});

test("CHNOTICE the app explains offline expiry limits in both timer and security views", async (t) => {
  const f = await chatFixture(t);
  const ana = await person(t, f, "ana");
  await ana.until("Your chats will appear here");
  await ana.press("New chat");
  await ana.press("ben");
  await ana.press("Disappearing messages: never");
  let view;
  await act(async () => {
    view = TestRenderer.create(React.createElement(ana.app.SecurityExplainerScreen));
  });
  t.after(() => act(() => view.unmount()));
  for (const copy of [ana.screen(), plain(view.toJSON())]) {
    assert.doesNotMatch(copy, /removed from every device/i);
    assert.match(copy, /timer starts when you tap Send/i);
    assert.match(copy, /offline/i);
    assert.match(copy, /screenshots/i);
    assert.match(copy, /backups/i);
  }
  await ana.press("After 24 hours");
  assert.ok(ana.find("Disappearing messages: after 24 hours"));
  await ana.press("Disappearing messages: after 24 hours");
  await ana.press("After 7 days");
  assert.ok(ana.find("Disappearing messages: after 7 days"));
  await ana.write("timer fixture");
  await ana.until("Expires ");
  await ana.until("Waiting to send");
  ana.net.offline = true;
  await ana.sync();
  await ana.until("Timed messages can expire before you reconnect.");
  await ana.close();
});

test("CHNOTICE interrupted local erasure and a restored file cannot revive history without its key", async (t) => {
  const phone = createPhone(t, "ios");
  phone.auth = {};
  const app = await openApp(phone);
  const local = await app.openAppChat("account-ana");
  const [key] = phone.keys.keys();
  const file = key + ".db";
  const peer = await app.openAppChat("account-ben");
  const fixture = new TextEncoder().encode("synthetic history");
  const peerFixture = new TextEncoder().encode("unrelated synthetic history");
  await local.commit(new Map([["history", fixture]]));
  await peer.commit(new Map([["history", peerFixture]]));
  const encrypted = phone.file(file);
  assert.equal(encrypted.includes(fixture), false);
  const remove = phone.remove;
  phone.remove = (name) => {
    assert.equal(name, file);
    assert.equal(phone.keys.has(key), false);
    throw new Error("interrupted unlink");
  };
  await assert.rejects(app.clearAccountChat("account-ana"), /interrupted unlink/);
  await assert.rejects(local.read("history"), { code: "CHAT_CLOSED" });
  assert.equal(phone.has(file), true);
  phone.remove = remove;
  const restarted = await openApp(phone);
  await assert.rejects(restarted.openAppChat("account-ana"), { code: "CHAT_STORAGE_INVALID" });
  await restarted.clearAccountChat("account-ana");
  assert.equal(phone.has(file), false);
  writeFileSync(join(phone.folder, file), encrypted);
  const restored = await openApp(phone);
  await assert.rejects(restored.openAppChat("account-ana"), { code: "CHAT_STORAGE_INVALID" });
  assert.equal(phone.keys.has(key), false);
  await restored.clearAccountChat("account-ana");
  assert.equal(phone.has(file), false);
  assert.deepEqual(await peer.read("history"), peerFixture);
  peer.close();
  const other = await app.openAppChat("account-ben");
  assert.deepEqual(await other.read("history"), peerFixture);
  await app.clearAccountChat("account-ben");
});
