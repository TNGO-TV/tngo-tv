import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const yaml = createRequire(import.meta.url)("js-yaml");
const workflow = (name) =>
  yaml.load(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
const publicValues = {
  EXPO_PUBLIC_TNGO_API_ORIGIN: "https://tngo.tv",
  EXPO_PUBLIC_TRIGGER_ISSUER: "https://customer-auth.tervory.com",
  EXPO_PUBLIC_TRIGGER_CLIENT_ID: "404840740061972995",
  EXPO_PUBLIC_TRIGGER_ORG_ID: "466967818264006861032333092885",
  EXPO_PUBLIC_TRIGGER_NATIVE_READY: "true",
  EXPO_PUBLIC_TRIGGER_ACCOUNT_DELETE_READY: "true",
};
function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), "mobile-release-workflow-"));
  try {
    mkdirSync(join(dir, "bin"));
    for (const name of ["npm", "npx"]) {
      writeFileSync(join(dir, "bin", name), '#!/bin/sh\nprintf "%s\\n" "$*" >> commands.log\n', {
        mode: 0o700,
      });
    }
    const execute = (script, env = {}) =>
      spawnSync("bash", ["-e", "-o", "pipefail", "-c", script], {
        cwd: dir,
        encoding: "utf8",
        env: {
          PATH: `${join(dir, "bin")}:${process.env.PATH}`,
          ...publicValues,
          EXPO_TOKEN: "fixture-token-not-for-bundler",
          ...env,
        },
      });
    run({ dir, execute });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("EAS jobs forward exactly the six public values and keep Expo credentials out of the profile", () => {
  for (const [name, job, profile] of [
    ["mobile-release", "build", "production"],
    ["mobile-preview", "android", "preview"],
  ]) {
    const jobs = workflow(name).jobs;
    const selectedJob = jobs[job] ?? Object.values(jobs)[0];
    const build = selectedJob.steps.find((step) =>
      step.run?.includes('fs.writeFileSync("eas.json"'),
    );
    assert.ok(build);
    fixture(({ dir, execute }) => {
      writeFileSync(
        join(dir, "eas.json"),
        JSON.stringify({ build: { [profile]: { extends: "base", env: { PRESERVED: "yes" } } } }),
      );
      const result = execute(build.run, { BUILD_PROFILE: profile, BUILD_PLATFORM: "android" });
      assert.equal(result.status, 0, result.stderr);
      const config = JSON.parse(readFileSync(join(dir, "eas.json"), "utf8"));
      assert.deepEqual(config.build[profile].env, { PRESERVED: "yes", ...publicValues });
      assert.ok(!JSON.stringify(config).includes("fixture-token-not-for-bundler"));
      assert.match(readFileSync(join(dir, "commands.log"), "utf8"), /--freeze-credentials/);
    });
    fixture(({ dir, execute }) => {
      writeFileSync(join(dir, "eas.json"), JSON.stringify({ build: { [profile]: {} } }));
      assert.notEqual(
        execute(build.run, { BUILD_PROFILE: profile, EXPO_PUBLIC_TRIGGER_CLIENT_ID: "" }).status,
        0,
      );
    });
  }
});

test("store releases fail closed on missing token, project, readiness or incompatible platform", () => {
  const job = Object.values(workflow("mobile-release").jobs)[0];
  const gate = job.steps.find((step) => step.run?.includes("releaseReady"));
  assert.ok(gate);
  for (const profile of ["testflight", "production"]) {
    fixture(({ dir, execute }) => {
      const writeApp = (projectId, releaseReady) =>
        writeFileSync(
          join(dir, "app.json"),
          JSON.stringify({ expo: { extra: { eas: { projectId }, releaseReady } } }),
        );
      const env = { BUILD_PLATFORM: "ios", BUILD_PROFILE: profile };
      writeApp("fixture-project", true);
      assert.equal(execute(gate.run, env).status, 0);
      assert.notEqual(execute(gate.run, { ...env, EXPO_TOKEN: "" }).status, 0);
      writeApp("", true);
      assert.notEqual(execute(gate.run, env).status, 0);
      for (const readiness of [false, "true", null]) {
        writeApp("fixture-project", readiness);
        assert.notEqual(execute(gate.run, env).status, 0);
      }
      writeApp("fixture-project", true);
      assert.notEqual(execute(gate.run, { ...env, BUILD_PLATFORM: "invalid" }).status, 0);
    });
  }
});

test("Android workflow keeps both binary gates, 64-bit builds and public Trigger inputs", () => {
  const config = workflow("mobile-android-apk");
  const job = Object.values(config.jobs)[0];
  for (const key of Object.keys(publicValues)) assert.ok(job.env[key]);
  const script = job.steps.map((step) => step.run ?? "").join("\n");
  for (const task of ["assembleRelease", "bundleRelease"])
    assert.ok(script.includes(`./gradlew ${task} -PreactNativeArchitectures=arm64-v8a,x86_64`));
  for (const archive of ["APK", "AAB"])
    assert.ok(script.includes(`bash scripts/security/verify-android-binary.sh "$${archive}"`));
  assert.match(script, /android:allowBackup/);
  assert.match(script, /sha256sum --check/);
  assert.equal(
    job.steps.filter((step) => step.uses?.startsWith("actions/upload-artifact@")).length,
    2,
  );
  for (const step of job.steps.filter((step) => step.run)) {
    assert.equal(spawnSync("bash", ["-n"], { input: step.run }).status, 0);
  }
});

test("Android backup gate reads the application flag and requires 64-bit libraries in both archives", () => {
  const job = Object.values(workflow("mobile-android-apk").jobs)[0];
  const script = job.steps.find((step) =>
    step.run?.includes("Expected 64-bit native libraries"),
  ).run;
  const python = script.split("<<'PYTHON'\n")[1].split("\nPYTHON")[0];
  fixture(({ dir }) => {
    const aapt = join(dir, "aapt2");
    const manifest = join(dir, "manifest.txt");
    writeFileSync(aapt, '#!/bin/sh\ncat "$(dirname "$0")/manifest.txt"\n', { mode: 0o700 });
    const apk = join(dir, "fixture.apk");
    const aab = join(dir, "fixture.aab");
    const makeArchives = (withNative) => {
      const generated = spawnSync("python3", [
        "-c",
        'import sys,zipfile\nfor p in sys.argv[1:3]:\n with zipfile.ZipFile(p,"w") as z: z.writestr("lib/arm64-v8a/libfixture.so" if sys.argv[3]=="yes" else "empty.txt",b"fixture")',
        apk,
        aab,
        withNative ? "yes" : "no",
      ]);
      assert.equal(generated.status, 0);
    };
    const execute = () =>
      spawnSync("python3", ["-", apk, aab, aapt], { input: python, encoding: "utf8" });
    makeArchives(true);
    writeFileSync(
      manifest,
      "E: manifest\n  E: application\n    A: android:allowBackup(0x01010280)=(type 0x12)0x0\n",
    );
    assert.equal(execute().status, 0);
    for (const xml of [
      "E: manifest\n  E: application\n    A: android:allowBackup(0x01010280)=(type 0x12)0xffffffff\n",
      "E: manifest\n  E: application\n    E: activity\n      A: android:allowBackup(0x01010280)=(type 0x12)0x0\n",
    ]) {
      writeFileSync(manifest, xml);
      assert.notEqual(execute().status, 0);
    }
    writeFileSync(
      manifest,
      "E: manifest\n  E: application\n    A: android:allowBackup(0x01010280)=(type 0x12)0x0\n",
    );
    makeArchives(false);
    assert.notEqual(execute().status, 0);
  });
});
