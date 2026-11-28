import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("server-rendered sections resume when the entry dialog closes or is removed", async () => {
  let notify,
    disconnected,
    observers = 0;
  class Observer {
    constructor(callback) {
      notify = callback;
      observers++;
    }
    observe() {}
    disconnect() {
      disconnected = true;
    }
  }
  const { waitForAgeDialog } = await load("app/figma-layouts/age-dialog.ts", {
    MutationObserver: Observer,
  });
  for (const change of [{ open: false }, { isConnected: false }]) {
    disconnected = false;
    const dialog = { open: true, isConnected: true, parentNode: {} };
    const before = observers;
    const promise = waitForAgeDialog(dialog);
    assert.equal(waitForAgeDialog(dialog), promise);
    assert.equal(observers, before + 1);
    let resolved = false;
    promise.then(() => {
      resolved = true;
    });
    notify();
    await Promise.resolve();
    assert.equal(resolved, false);
    Object.assign(dialog, change);
    notify();
    await promise;
    assert.ok(resolved && disconnected);
  }
});
