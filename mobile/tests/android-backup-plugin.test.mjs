import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const MOBILE_ROOT = path.resolve(import.meta.dirname, "..");

test("mobile/app.json registers with-disable-android-backup plugin", () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, "app.json"), "utf8"));
  assert.ok(Array.isArray(appJson.expo.plugins), "expo.plugins must be an array");
  assert.ok(
    appJson.expo.plugins.includes("./plugins/with-disable-android-backup"),
    "expo.plugins must register ./plugins/with-disable-android-backup",
  );
});

test("with-disable-android-backup forces allowBackup=false and usesCleartextTraffic=false", () => {
  const plugin = require(path.join(MOBILE_ROOT, "plugins", "with-disable-android-backup.js"));
  assert.equal(typeof plugin, "function");
  assert.equal(typeof plugin.applyAndroidSecurityHardening, "function");

  const manifest = {
    manifest: {
      application: [
        {
          $: {
            "android:name": ".MainApplication",
            "android:allowBackup": "true",
            "android:usesCleartextTraffic": "true",
          },
        },
      ],
    },
  };

  const hardened = plugin.applyAndroidSecurityHardening(manifest);
  const attrs = hardened.manifest.application[0].$;
  assert.equal(attrs["android:allowBackup"], "false");
  assert.equal(attrs["android:usesCleartextTraffic"], "false");
  assert.equal(attrs["android:name"], ".MainApplication");
});
