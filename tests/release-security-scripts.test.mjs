import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import vm from "node:vm";
import { checkResponses } from "../scripts/security/passive-response-checks.mjs";
import { startSyntheticServer } from "../scripts/load/run-synthetic-scale.mjs";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml");
const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const exec = (command, args, env = {}) =>
  spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: { PATH: process.env.PATH, PYTHONDONTWRITEBYTECODE: "1", ...env },
  });
const ok = (result) => assert.equal(result.status, 0, result.stderr || result.stdout);
function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), "release-security-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
function zip(path, entries) {
  ok(
    exec("python3", [
      "-c",
      "import json,sys,zipfile\nwith zipfile.ZipFile(sys.argv[1],'w') as z:\n for k,v in json.loads(sys.argv[2]).items(): z.writestr(k,v)",
      path,
      JSON.stringify(entries),
    ]),
  );
}

const commands = new Set([
  "assertTrue",
  "evalScript",
  "runFlow",
  "launchApp",
  "stopApp",
  "assertVisible",
  "assertNotVisible",
  "tapOn",
  "scrollUntilVisible",
  "takeScreenshot",
  "setAirplaneMode",
  "inputText",
  "extendedWaitUntil",
  "hideKeyboard",
  "waitForAnimationToEnd",
  "pressKey",
  "swipe",
]);
test("all Maestro files parse as metadata plus supported command arrays", () => {
  const files = readdirSync(join(root, "mobile/e2e/maestro")).filter((name) =>
    name.endsWith(".yaml"),
  );
  assert.ok(files.length >= 4);
  for (const name of files) {
    const docs = yaml.loadAll(read(`mobile/e2e/maestro/${name}`));
    assert.equal(docs.length, 2, name);
    const [metadata, steps] = docs;
    assert.equal(metadata.appId, "tv.tngo.app");
    assert.ok(metadata.name && Array.isArray(metadata.tags));
    assert.ok(Array.isArray(steps) && steps.length > 0);
    const hookCommands = (metadata.onFlowComplete ?? []).flatMap(
      (step) => step.runFlow?.commands ?? [],
    );
    for (const step of [...steps, ...(metadata.onFlowComplete ?? []), ...hookCommands]) {
      const key = typeof step === "string" ? step : Object.keys(step)[0];
      assert.ok(commands.has(key), `${name}: unsupported command ${key}`);
      if (typeof step === "object") assert.equal(Object.keys(step).length, 1);
      if (["assertVisible", "tapOn"].includes(key) && typeof step[key] === "object") {
        assert.ok(step[key].text || step[key].id);
        assert.notEqual(step[key].optional, true, "Required checks must not silently skip");
      }
    }
  }
});
test("new flows fail closed, restore Android networking and never submit deletion", () => {
  const [meta, events] = yaml.loadAll(read("mobile/e2e/maestro/03-events-offline-and-theme.yaml"));
  assert.match(meta.onFlowComplete[0].runFlow.when.true, /eventsRestoreNetwork === true/);
  assert.deepEqual(meta.onFlowComplete[0].runFlow.commands[0], { setAirplaneMode: "disabled" });
  assert.match(events[0].evalScript, /eventsRestoreNetwork = false/);
  assert.match(events[1].assertTrue, /android/);
  assert.ok(events.some((s) => s.setAirplaneMode === "enabled"));
  const [, account] = yaml.loadAll(
    read("mobile/e2e/maestro/04-account-deletion-and-compliance.yaml"),
  );
  assert.match(account[0].assertTrue, /ISOLATED_FIXTURE/);
  assert.equal(account.filter((s) => s.tapOn === "Cancel").length, 2);
  assert.ok(!account.some((s) => s.tapOn === "Permanently delete account"));
  assert.ok(account.some((s) => s.assertVisible?.enabled === false));
  assert.ok(account.some((s) => s.assertVisible?.enabled === true));
  const source = read("mobile/src/account-compliance.tsx");
  for (const label of [
    "Delete your account?",
    "Permanently delete account",
    "Type DELETE to confirm account deletion",
    "Security and data handling",
  ])
    assert.ok(source.includes(label));
  for (const [label, href] of [
    ["Terms", "/legal/terms"],
    ["Privacy", "/legal/privacy"],
    ["Security and data handling", "/social/security"],
  ])
    assert.ok(source.includes(JSON.stringify(label) + ", " + JSON.stringify(href)));
  assert.match(read("mobile/src/App.tsx"), /deletion=\{/);
  assert.match(read("mobile/src/transport.ts"), /path === "\/api\/account\/delete"/);
});
test("security shell files pass bash syntax; load JavaScript parses", () => {
  for (const file of readdirSync(join(root, "scripts/security")).filter((f) => f.endsWith(".sh")))
    ok(exec("bash", ["-n", `scripts/security/${file}`]));
  ok(exec("node", ["--check", "scripts/load/tngo-k6-scale.js"]));
  ok(exec("node", ["--check", "scripts/load/run-synthetic-scale.mjs"]));
});

const fixture = () => JSON.parse(read("scripts/security/fixtures/release-responses.json"));
test("passive fixture checks succeed without network and reject unsafe/missing response evidence", () => {
  assert.equal(checkResponses(fixture()).checked, 6);
  for (const mutate of [
    (s) => s.responses.pop(),
    (s) => {
      s.responses[1].path = "/events";
    },
    (s) => {
      s.responses[4].status = 200;
    },
    (s) => {
      s.responses[4].body.accountId = "synthetic-private-field";
    },
    (s) => {
      delete s.responses[0].headers["content-security-policy"];
    },
    (s) => {
      s.responses[0].headers["strict-transport-security"] = "max-age=0";
    },
    (s) => {
      s.responses[0].headers["access-control-allow-origin"] = "*";
    },
    (s) => {
      s.responses[0].headers["set-cookie"] = ["fixture=synthetic; Secure"];
    },
    (s) => {
      delete s.responses[4].headers["cache-control"];
    },
  ]) {
    const snapshot = fixture();
    mutate(snapshot);
    assert.throws(() => checkResponses(snapshot));
  }
  ok(exec("bash", ["scripts/security/owasp-zap-api-scan.sh"]));
  assert.notEqual(
    exec("bash", ["scripts/security/owasp-zap-api-scan.sh", "https://example.invalid"]).status,
    0,
  );
});

function loadK6(env, response = { status: 200, body: `tngo-synthetic-v1:${"a".repeat(48)}` }) {
  const requests = [];
  const source = read("scripts/load/tngo-k6-scale.js")
    .replace(/^import .*;\n/gm, "")
    .replace(/export /g, "");
  const context = {
    __ENV: env,
    http: {
      get: (...args) => {
        requests.push(args);
        return response;
      },
      expectedStatuses: (s) => s,
    },
    check: () => {},
    sleep: () => {},
  };
  vm.createContext(context);
  vm.runInContext(`${source}\nglobalThis.result = { options, setup, capability };`, context);
  return { ...context.result, requests };
}
const loadEnv = {
  TNGO_SYNTHETIC_ORIGIN: "http://127.0.0.1:34567",
  TNGO_SYNTHETIC_NONCE: "a".repeat(48),
  TNGO_SYNTHETIC_PROFILE: "stress",
};
test("k6 rejects external/malformed targets before requests and caps stress at 2000", () => {
  for (const origin of [
    undefined,
    "https://tngo.tv",
    "http://localhost:34567",
    "http://127.0.0.1:70000",
    "http://127.0.0.1:34567/path",
    "http://127.0.0.1:34567@elsewhere.invalid",
  ])
    assert.throws(() => loadK6({ ...loadEnv, TNGO_SYNTHETIC_ORIGIN: origin }));
  assert.throws(() => loadK6({ ...loadEnv, BASE_URL: "https://example.invalid" }));
  assert.throws(() => loadK6({ ...loadEnv, TNGO_SYNTHETIC_PROFILE: "huge" }));
  const run = loadK6(loadEnv);
  const scenarios = Object.values(run.options.scenarios);
  assert.equal(scenarios.length, 5);
  assert.equal(
    scenarios.reduce((sum, s) => sum + Math.max(...s.stages.map((v) => v.target)), 0),
    2000,
  );
  assert.equal(run.options.thresholds.http_req_failed[0], "rate<0.001");
  assert.ok(run.options.thresholds.http_req_duration.includes("p(99)<1500"));
  assert.equal(run.options.maxRedirects, 0);
  run.setup();
  run.capability();
  assert.equal(run.requests[1][1].responseCallback, 401);
  assert.equal(run.requests[1][1].headers, undefined);
  assert.throws(() => loadK6(loadEnv, { status: 200, body: "other server" }).setup());
});
test("synthetic server only serves fixed loopback fixtures and refuses writes", async () => {
  const server = await startSyntheticServer();
  try {
    for (const { path, status, body } of fixture().responses) {
      const response = await fetch(server.origin + path);
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), body);
    }
    assert.equal((await fetch(server.origin + "/events")).status, 404);
    assert.equal((await fetch(server.origin + "/calendar", { method: "POST" })).status, 405);
  } finally {
    await server.close();
  }
});

test("device planners validate format, explicit dry-run, catalog model/API and platform", (t) => {
  const temp = temporary(t);
  const apk = join(temp, "app.apk"),
    aab = join(temp, "app.aab"),
    ipa = join(temp, "app.ipa"),
    tests = join(temp, "tests.zip");
  zip(apk, { "AndroidManifest.xml": "synthetic archive-shape fixture, not a build" });
  zip(aab, { "base/manifest/AndroidManifest.xml": "synthetic" });
  zip(ipa, { "Payload/Fixture.app/Info.plist": "synthetic" });
  zip(tests, { "package.json": "{}" });
  const catalog = join(temp, "catalog.json");
  writeFileSync(
    catalog,
    JSON.stringify([
      {
        id: "synthetic-device",
        form: "PHYSICAL",
        supportedVersionIds: ["31", "36"],
        manufacturer: "Synthetic",
      },
    ]),
  );
  const args = [
    "scripts/security/run-firebase-test-lab.sh",
    "--dry-run",
    "--app",
    apk,
    "--project",
    "fixture-project",
    "--catalog",
    catalog,
    "--device",
    "synthetic-device:36",
    "--framework",
    "robo",
  ];
  const valid = exec("bash", args);
  ok(valid);
  assert.equal(JSON.parse(valid.stdout).mode, "DRY_RUN_ONLY");
  for (const artifact of [aab, apk]) {
    const copy = [...args];
    copy[3] = artifact;
    ok(exec("bash", copy));
  }
  assert.notEqual(
    exec(
      "bash",
      args.filter((a) => a !== "--dry-run"),
    ).status,
    0,
  );
  assert.notEqual(
    exec(
      "bash",
      args.map((a) => (a === "robo" ? "maestro" : a)),
    ).status,
    0,
  );
  assert.notEqual(
    exec(
      "bash",
      args.map((a) => (a === "synthetic-device:36" ? "synthetic-device:35" : a)),
    ).status,
    0,
  );
  assert.notEqual(
    exec(
      "bash",
      args.map((a) => (a === apk ? ipa : a)),
    ).status,
    0,
  );
  const instrumentation = args.map((a) => (a === "robo" ? "instrumentation" : a));
  assert.notEqual(exec("bash", instrumentation).status, 0);
  ok(exec("bash", [...instrumentation, "--tests", apk]));
  writeFileSync(
    catalog,
    JSON.stringify([{ id: "synthetic-device", form: "VIRTUAL", supportedVersionIds: ["36"] }]),
  );
  assert.notEqual(exec("bash", args).status, 0);
  const arn = "arn:aws:devicefarm:us-west-2::device:synthetic";
  for (const platform of ["android", "ios"]) {
    writeFileSync(
      catalog,
      JSON.stringify({
        devices: [
          { arn, platform: platform.toUpperCase(), availability: "AVAILABLE", name: "Synthetic" },
        ],
      }),
    );
    const aws = [
      "scripts/security/run-aws-device-farm.sh",
      "--dry-run",
      "--app",
      platform === "ios" ? ipa : apk,
      "--tests",
      tests,
      "--platform",
      platform,
      "--project",
      "arn:aws:devicefarm:us-west-2:000000000000:project:synthetic",
      "--catalog",
      catalog,
      "--device",
      arn,
      "--framework",
      "appium",
    ];
    ok(exec("bash", aws));
    assert.notEqual(
      exec(
        "bash",
        aws.map((a) => (a === "appium" ? "fuzz" : a)),
      ).status,
      0,
    );
    assert.notEqual(
      exec(
        "bash",
        aws.map((a) => (a === "appium" ? "maestro" : a)),
      ).status,
      0,
    );
    writeFileSync(
      catalog,
      JSON.stringify({
        devices: [{ arn, platform: platform.toUpperCase(), availability: "BUSY" }],
      }),
    );
    assert.notEqual(exec("bash", aws).status, 0);
  }
});

test("binary parsers reject policy regressions and accept >=16 KB, not only exactly 16 KB", () => {
  ok(
    exec("python3", [
      "-c",
      `
from scripts.security.verify_android_binary import xml_manifest, apk_manifest, elf_alignment
manifest = '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-sdk android:targetSdkVersion="36"/><application android:debuggable="false" android:usesCleartextTraffic="false"/></manifest>'
xml_manifest(manifest,36)
def fails(call):
 try: call()
 except ValueError: return
 raise AssertionError('Expected rejection')
for bad in [manifest.replace('36','35'), manifest.replace('debuggable="false"','debuggable="true"'), manifest.replace(' android:usesCleartextTraffic="false"',''), manifest.replace('<application','<uses-permission android:name="android.permission.READ_CONTACTS"/><application')]: fails(lambda: xml_manifest(bad,36))
xml_manifest(manifest.replace('36','35'),35)
for align in ['0x4000','0x10000']: elf_alignment(' LOAD 0x0000 0x0000 0x0000 0x100 0x100 R E '+align)
for text in ['', ' LOAD 0x0000 0x0000 0x0000 0x100 0x100 R E 0x1000',' LOAD 0x1000 0x0000 0x0000 0x100 0x100 R E 0x4000']: fails(lambda: elf_alignment(text))
xmltree = 'E: manifest\\n  E: uses-sdk\\n    A: android:targetSdkVersion(0x01010270)=(type 0x10)0x24\\n  E: application\\n    A: android:debuggable(0x0101000f)=(type 0x12)0x0\\n    A: android:usesCleartextTraffic(0x010104ec)=(type 0x12)0x0'
apk_manifest(xmltree,36)
apk_manifest('E: manifest\\n  E: uses-sdk\\n    A: http://schemas.android.com/apk/res/android:targetSdkVersion(0x01010270)=36\\n  E: application\\n    A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)=false\\n    A: http://schemas.android.com/apk/res/android:usesCleartextTraffic(0x010104ec)=false',36)
fails(lambda: apk_manifest(xmltree.replace('0x24','0x23'),36))
fails(lambda: apk_manifest(xmltree.replace('  E: application','  E: application\\n    E: activity'),36))
`,
    ]),
  );
});
test("archive verifier checks actual members, tools fail closed and secret output stays redacted", (t) => {
  const temp = temporary(t),
    apk = join(temp, "synthetic.apk");
  const aapt = join(temp, "aapt2"),
    align = join(temp, "zipalign");
  writeFileSync(
    aapt,
    `#!/bin/sh\ncat <<'XML'\nE: manifest\n  E: uses-sdk\n    A: android:targetSdkVersion(0x01010270)=(type 0x10)0x24\n  E: application\n    A: android:debuggable(0x0101000f)=(type 0x12)0x0\n    A: android:usesCleartextTraffic(0x010104ec)=(type 0x12)0x0\nXML\n`,
  );
  writeFileSync(align, "#!/bin/sh\nexit 0\n");
  chmodSync(aapt, 0o755);
  chmodSync(align, 0o755);
  const env = { AAPT2: aapt, ZIPALIGN: align };
  const invoke = () => exec("bash", ["scripts/security/verify-android-binary.sh", apk], env);
  zip(apk, {
    "AndroidManifest.xml": "synthetic mocked decoder input",
    "classes.dex": "synthetic DEX shape",
  });
  ok(invoke()); // Only tests wiring with mock tools, never release evidence.
  writeFileSync(align, "#!/bin/sh\nexit 1\n");
  assert.notEqual(invoke().status, 0);
  writeFileSync(align, "#!/bin/sh\nexit 0\n");
  const sentinel = "sk_test_" + "z".repeat(30);
  zip(apk, {
    "AndroidManifest.xml": "synthetic",
    "classes.dex": "synthetic",
    "assets/index.android.bundle": sentinel,
  });
  const failed = invoke();
  assert.notEqual(failed.status, 0);
  assert.ok(!`${failed.stdout}${failed.stderr}`.includes(sentinel));
  // Real PEM private key material fails closed, while jose PEM parser constants and CSS mask-border-* strings do not false-positive.
  const pemStart = ["-----BEGIN ", "PRIVATE KEY-----"].join("");
  const pemEnd = ["-----END ", "PRIVATE KEY-----"].join("");
  zip(apk, {
    "AndroidManifest.xml": "synthetic",
    "classes.dex": "synthetic",
    "assets/index.android.bundle": `const pemHeader = "${pemStart}"; const css = "mask-border-slicmask-border-widtkground-position";`,
  });
  ok(invoke());
  const pemBody = "A".repeat(48);
  zip(apk, {
    "AndroidManifest.xml": "synthetic",
    "classes.dex": "synthetic",
    "assets/index.android.bundle": `${pemStart}\n${pemBody}\n${pemEnd}`,
  });
  const pemFailed = invoke();
  assert.notEqual(pemFailed.status, 0);
  assert.ok(!`${pemFailed.stdout}${pemFailed.stderr}`.includes(pemBody));
  zip(apk, {
    "AndroidManifest.xml": "synthetic",
    "classes.dex": "synthetic",
    "lib/arm64-v8a/libfixture.so": "not ELF",
  });
  assert.notEqual(invoke().status, 0);
  assert.notEqual(
    exec("bash", ["scripts/security/verify-android-binary.sh", join(temp, "missing.aab")]).status,
    0,
  );
});

test("AAB decodes every module, rejects unsafe module permissions and requires 16 KB config", (t) => {
  const temp = temporary(t),
    aab = join(temp, "synthetic.aab"),
    jar = join(temp, "bundletool.jar"),
    java = join(temp, "java");
  writeFileSync(jar, "mock tool marker");
  writeFileSync(
    java,
    `#!/usr/bin/env python3
import os,sys
if sys.argv[4] == 'config': print(os.environ['FIXTURE_CONFIG'])
else: print(os.environ['FIXTURE_BASE'] if '--module=base' in sys.argv else os.environ['FIXTURE_FEATURE'])
`,
  );
  chmodSync(java, 0o755);
  zip(aab, {
    "base/manifest/AndroidManifest.xml": "protobuf fixture",
    "feature/manifest/AndroidManifest.xml": "protobuf fixture",
    "BundleConfig.pb": "fixture",
    "base/dex/classes.dex": "fixture",
  });
  const base =
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-sdk android:targetSdkVersion="36"/><application android:debuggable="false" android:usesCleartextTraffic="false"/></manifest>';
  const env = {
    PATH: `${temp}:${process.env.PATH}`,
    BUNDLETOOL_JAR: jar,
    FIXTURE_BASE: base,
    FIXTURE_FEATURE: "<manifest/>",
    FIXTURE_CONFIG: JSON.stringify({
      optimizations: { uncompressNativeLibraries: { alignment: "PAGE_ALIGNMENT_16K" } },
    }),
  };
  const invoke = (overrides = {}) =>
    exec("bash", ["scripts/security/verify-android-binary.sh", aab], { ...env, ...overrides });
  const passed = invoke();
  ok(passed);
  assert.match(passed.stdout, /Delivery APK ZIP alignment remains unverified/);
  assert.notEqual(invoke({ FIXTURE_CONFIG: '{"unrelated":"PAGE_ALIGNMENT_16K"}' }).status, 0);
  assert.notEqual(invoke({ BUNDLETOOL_JAR: "" }).status, 0);
  for (const permission of [
    "READ_MEDIA_IMAGES",
    "READ_EXTERNAL_STORAGE",
    "ACCESS_FINE_LOCATION",
    "READ_CONTACTS",
  ]) {
    assert.notEqual(
      invoke({
        FIXTURE_FEATURE: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-permission android:name="android.permission.${permission}"/></manifest>`,
      }).status,
      0,
    );
  }
});

test("real readelf output from synthetic ELF binaries distinguishes 4 KB and 16 KB LOAD alignment", (t) => {
  const temp = temporary(t);
  // Minimal synthetic ELF64 program header; not a release/mobile library.
  ok(
    exec("python3", [
      "-c",
      `
import struct,subprocess,sys
from pathlib import Path
from scripts.security.verify_android_binary import elf_alignment
for align in (4096,16384,65536):
 ident=b'\\x7fELF'+bytes([2,1,1])+bytes(9)
 header=struct.pack('<16sHHIQQQIHHHHHH',ident,3,183,1,0,64,0,0,64,56,1,0,0,0)
 program=struct.pack('<IIQQQQQQ',1,5,0,0,0,120,120,align)
 path=Path(sys.argv[1])/f'fixture-{align}.so'; path.write_bytes(header+program)
 output=subprocess.check_output(['readelf','-lW',str(path)],text=True)
 if align >=16384: elf_alignment(output)
 else:
  try: elf_alignment(output)
  except ValueError: pass
  else: raise AssertionError('4 KB should fail')
`,
      temp,
    ]),
  );
});
