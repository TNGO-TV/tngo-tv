import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("responsive annotations follow visible DOM nodes across devices and clean up on unmount", async (t) => {
  const makeNode = (ids, visible = true) => {
    const attrs = new Map(
      ["phone", "desktop", "tv"].map((device, index) => [`data-figma-${device}`, ids[index]]),
    );
    return {
      attrs,
      getAttribute: (key) => attrs.get(key) ?? null,
      setAttribute: (key, value) => attrs.set(key, value),
      removeAttribute: (key) => attrs.delete(key),
      getClientRects: () => (visible ? [{}] : []),
    };
  };
  const root = makeNode(["78:560", "77:457", "75:4246"]);
  const media = makeNode(["78:581", "77:503", "116:11916"]);
  const hidden = makeNode(["78:568", "77:486", "116:11900"], false);
  root.querySelectorAll = () => [media, hidden];
  const screen = () => ({
    matches: false,
    listeners: new Set(),
    addEventListener(event, listener) {
      this.listeners.add(listener);
    },
    removeEventListener(event, listener) {
      this.listeners.delete(listener);
    },
  });
  const phone = screen(),
    tv = screen();
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { getElementById: (id) => (id === "ed-surface" ? root : null) },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { matchMedia: (query) => (query.includes("max-width") ? phone : tv) },
  });
  t.after(() => {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
  });
  let cleanup;
  const { ResponsiveFigmaNodes } = await load("app/home-sections/responsive-figma-nodes.tsx", {
    useEffect: (effect) => {
      cleanup = effect();
    },
  });
  ResponsiveFigmaNodes({ rootId: "ed-surface" });
  assert.equal(root.attrs.get("data-figma-node"), "77:457");
  assert.equal(media.attrs.get("data-figma-node"), "77:503");
  assert.equal(hidden.attrs.has("data-figma-node"), false);
  phone.matches = true;
  for (const listener of phone.listeners) listener();
  assert.equal(root.attrs.get("data-figma-node"), "78:560");
  assert.equal(media.attrs.get("data-figma-node"), "78:581");
  phone.matches = false;
  tv.matches = true;
  for (const listener of tv.listeners) listener();
  assert.equal(root.attrs.get("data-figma-node"), "75:4246");
  assert.equal(media.attrs.get("data-figma-node"), "116:11916");
  cleanup();
  assert.equal(phone.listeners.size + tv.listeners.size, 0);
  for (const node of [root, media, hidden]) assert.equal(node.attrs.has("data-figma-node"), false);
});
