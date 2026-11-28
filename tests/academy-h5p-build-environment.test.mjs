import assert from "node:assert/strict";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { h5pBuildEnvironment } from "../scripts/lib/h5p-build-environment.mjs";
const exec = promisify(execFile);
test("actual compiler subprocess environment excludes inherited service credentials and arbitrary variables", async () => {
  const inherited = {
    ...process.env,
    TNGO_ASSET_BUILD_CANARY: "private-value-must-not-enter-assets",
    OPENAI_API_KEY: "private-test-canary",
    CLOUDFLARE_API_TOKEN: "private-test-canary",
    npm_config_registry: "https://unselected.invalid",
    HOME: "/private/user-config",
  };
  const env = h5pBuildEnvironment(".sites-runtime/h5p-private-build", inherited);
  const { stdout } = await exec(
    process.execPath,
    [
      "-e",
      "console.log(JSON.stringify({keys:Object.keys(process.env),lang:process.env.LANG,tz:process.env.TZ,config:process.env.npm_config_userconfig}))",
    ],
    { env },
  );
  const observed = JSON.parse(stdout);
  for (const key of [
    "TNGO_ASSET_BUILD_CANARY",
    "OPENAI_API_KEY",
    "CLOUDFLARE_API_TOKEN",
    "HOME",
    "npm_config_registry",
  ])
    assert.equal(observed.keys.includes(key), false);
  assert.equal(observed.lang, "C.UTF-8");
  assert.equal(observed.tz, "UTC");
  assert.equal(observed.config, resolve(".sites-runtime/h5p-private-build/npm-user.config"));
});
