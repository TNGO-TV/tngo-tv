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
          activity: [{ $: { "android:name": ".MainActivity" } }],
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
  assert.equal(attrs["android:networkSecurityConfig"], "@xml/network_security_config");
  assert.equal(attrs["android:allowBackup"], "false");
  assert.equal(attrs["android:usesCleartextTraffic"], "false");
  assert.equal(attrs["android:name"], ".MainApplication");
});

const plugin = require(path.join(MOBILE_ROOT, "plugins/with-disable-android-backup.js"));
const { AndroidConfig } = require("expo/config-plugins");
const fixtureRoot = path.join(MOBILE_ROOT, "tests/fixtures/android-security");
const fixture = (name) => fs.readFileSync(path.join(fixtureRoot, name), "utf8");

test("generated Expo manifest exposes only the launcher and exact callback/invite routes", async () => {
  const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(
    path.join(fixtureRoot, "AndroidManifest.xml"),
  );
  const app = manifest.manifest.application[0];
  for (const kind of ["activity", "activity-alias", "service", "receiver", "provider"]) {
    (app[kind] ??= []).push({
      $: { "android:name": `fixture.${kind}`, "android:exported": "true" },
      "intent-filter": [{ action: [{ $: { "android:name": "fixture.ACTION" } }] }],
    });
    app[kind].push({ $: { "android:name": `fixture.Implicit${kind}` } });
  }
  plugin.applyAndroidSecurityHardening(manifest);
  assert.deepEqual(plugin.applyAndroidSecurityHardening(structuredClone(manifest)), manifest);
  for (const kind of ["activity", "activity-alias", "service", "receiver", "provider"]) {
    for (const component of app[kind]) {
      assert.equal(
        component.$["android:exported"],
        component.$["android:name"] === ".MainActivity" ? "true" : "false",
      );
    }
  }
  const main = app.activity[0];
  assert.equal(main.$["android:launchMode"], "singleTask", "OAuth must reach the running activity");
  const filters = main["intent-filter"];
  assert.equal(filters.length, 4);
  assert.deepEqual(filters[0], {
    action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
    category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
  });
  assert.deepEqual(
    filters.slice(1).map((f) => f.data),
    [
      [
        {
          $: {
            "android:scheme": "tv.tngo.app",
            "android:host": "auth",
            "android:path": "/callback",
          },
        },
      ],
      [
        { $: { "android:scheme": "tngo", "android:host": "invite", "android:path": "" } },
        { $: { "android:path": "/" } },
      ],
      [{ $: { "android:scheme": "https", "android:host": "tngo.tv", "android:path": "/invite" } }],
    ],
  );
  for (const filter of filters.slice(1)) {
    assert.deepEqual(filter.action, [{ $: { "android:name": "android.intent.action.VIEW" } }]);
    assert.deepEqual(filter.category.map((c) => c.$["android:name"]).sort(), [
      "android.intent.category.BROWSABLE",
      "android.intent.category.DEFAULT",
    ]);
  }
  assert.equal(filters[3].$["android:autoVerify"], "true");
  assert.doesNotMatch(JSON.stringify(filters), /exp\+|pathPrefix|http"/);
});

test("manifest shape drift fails closed", () => {
  for (const manifest of [
    {},
    { manifest: { application: [] } },
    { manifest: { application: [{}, {}] } },
    { manifest: { application: [{}] } },
  ]) {
    assert.throws(() => plugin.applyAndroidSecurityHardening(manifest));
  }
});

test("R8 and resource shrinking replace duplicate false properties without losing unrelated settings", () => {
  const properties = fixture("gradle.properties")
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const index = line.indexOf("=");
      return { type: "property", key: line.slice(0, index), value: line.slice(index + 1) };
    });
  for (const key of [
    "android.enableMinifyInReleaseBuilds",
    "android.enableShrinkResourcesInReleaseBuilds",
  ]) {
    properties.push(
      { type: "property", key, value: "false" },
      { type: "property", key, value: "false" },
    );
  }
  properties.push({ type: "comment", value: "fixture comment" });
  const output = plugin.applyGradleProperties(properties);
  for (const key of [
    "android.enableMinifyInReleaseBuilds",
    "android.enableShrinkResourcesInReleaseBuilds",
  ]) {
    assert.deepEqual(
      output.filter((item) => item.key === key),
      [{ type: "property", key, value: "true" }],
    );
  }
  assert.deepEqual(
    output.filter((item) => item.key === "android.minSdkVersion"),
    [{ type: "property", key: "android.minSdkVersion", value: "29" }],
  );
  assert.ok(output.some((item) => item.key === "hermesEnabled" && item.value === "true"));
  assert.ok(output.some((item) => item.value === "fixture comment"));
  assert.deepEqual(plugin.applyGradleProperties(output), output);
});

test("prebuild writes a system-only network policy and targeted R8 log stripping idempotently", async () => {
  const root = fs.mkdtempSync(path.join(MOBILE_ROOT, ".android-security-test-"));
  try {
    fs.mkdirSync(path.join(root, "app"));
    fs.writeFileSync(path.join(root, "app/proguard-rules.pro"), fixture("proguard-rules.pro"));
    await plugin.writeAndroidSecurityFiles(root);
    const xmlPath = path.join(root, "app/src/main/res/xml/network_security_config.xml");
    const xml = fs.readFileSync(xmlPath, "utf8");
    assert.match(xml, /<base-config cleartextTrafficPermitted="false">/);
    assert.match(xml, /<trust-anchors>\s*<certificates src="system"\s*\/>\s*<\/trust-anchors>/);
    assert.equal((xml.match(/<certificates\b/g) ?? []).length, 1);
    assert.doesNotMatch(xml, /src="user"|debug-overrides|domain-config|overridePins/);
    const rulesPath = path.join(root, "app/proguard-rules.pro");
    const rules = fs.readFileSync(rulesPath, "utf8");
    assert.ok(rules.startsWith(fixture("proguard-rules.pro").trimEnd()));
    assert.match(rules, /-keepattributes .*Annotation/);
    assert.match(rules, /native <methods>;/);
    assert.match(rules, /-assumenosideeffects class android\.util\.Log/);
    for (const method of ["v", "d", "i"]) {
      assert.ok(rules.includes(`public static int ${method}(java.lang.String, java.lang.String);`));
      assert.ok(
        rules.includes(
          `public static int ${method}(java.lang.String, java.lang.String, java.lang.Throwable);`,
        ),
      );
    }
    assert.doesNotMatch(
      rules,
      /public static int [we]\(|-dont(?:optimize|obfuscate|shrink)|-ignorewarnings/,
    );
    // Existing project rules survive. The managed additions do not blanket-keep libraries.
    assert.doesNotMatch(
      rules.split("# @generated begin")[1],
      /-keep class (?:expo|okhttp|com\.facebook)\.\*\*/,
    );
    await plugin.writeAndroidSecurityFiles(root);
    assert.equal(fs.readFileSync(xmlPath, "utf8"), xml);
    assert.equal(fs.readFileSync(rulesPath, "utf8"), rules);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("real Expo Gradle template enables optimization and v2/v3-only release variant signing", () => {
  const original = fixture("app-build.gradle");
  const output = plugin.applyAppBuildGradle(original);
  assert.match(output, /getDefaultProguardFile\("proguard-android-optimize.txt"\)/);
  assert.match(output, /minifyEnabled enableMinifyInReleaseBuilds/);
  assert.match(output, /shrinkResources enableShrinkResources.toBoolean\(\)/);
  assert.match(output, /onVariants\(selector\(\).withBuildType\("release"\)\)/);
  assert.match(output, /enableV1Signing.set\(false\)/);
  assert.match(output, /enableV2Signing.set\(true\)/);
  assert.match(output, /enableV3Signing.set\(true\)/);
  // Preserve template signing configuration and credentials; only variant scheme flags change.
  assert.ok(
    output.includes(
      original.slice(
        original.indexOf("    signingConfigs {"),
        original.indexOf("    buildTypes {"),
      ),
    ),
  );
  assert.equal(plugin.applyAppBuildGradle(output), output);
  assert.throws(() => plugin.applyAppBuildGradle("android {}"), /Unrecognized Expo/);
  assert.throws(
    () =>
      plugin.applyAppBuildGradle(
        original.replace("minifyEnabled enableMinifyInReleaseBuilds", "minifyEnabled false"),
      ),
    /Unrecognized Expo/,
  );
});
