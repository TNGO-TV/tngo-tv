import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { triggerFixture } from "./support/trigger-fixture.mjs";
import { createTransport } from "../src/transport.ts";

async function waitUntil(check) {
  const deadline = Date.now() + 3000;
  while (!check()) {
    if (Date.now() > deadline) throw Error("Entry point did not complete");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
async function entries() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const reactURL = pathToFileURL(`${root}node_modules/react/index.js`).href;
  const mocks = {
    "expo-crypto": `import { randomBytes, webcrypto, createHash } from 'node:crypto'; export const getRandomBytes=randomBytes; export const getRandomValues=v=>webcrypto.getRandomValues(v); export const CryptoDigestAlgorithm={SHA256:'sha256'}; export const CryptoEncoding={BASE64:'base64',HEX:'hex'}; export const digestStringAsync=async (alg,value,opts)=>createHash(alg).update(value).digest(opts.encoding);`,
    "expo-web-browser": `export const maybeCompleteAuthSession=()=>{}; export const openAuthSessionAsync=(...args)=>globalThis.__native.browser(...args);`,
    "expo-modules-core": `export class CodedError extends Error { constructor(code,message){super(message);this.code=code;} }`,
    "react-native": `export const Platform={OS:'ios',select:options=>options.ios??options.default}; export const View='View', Pressable='Pressable', Modal='Modal', ScrollView='ScrollView', TextInput='TextInput'; export const Linking={openURL:async()=>{}};`,
    "expo-secure-store": `export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY=3; export const getItemAsync=(...args)=>globalThis.__native.read(...args); export const setItemAsync=(...args)=>globalThis.__native.write(...args); export const deleteItemAsync=(...args)=>globalThis.__native.wipe(...args);`,
    "react-native-quick-crypto": `export const install=()=>{};`,
    foundations: `import React from '${reactURL}'; export const Copy=p=>React.createElement('Copy',p); export const Action=p=>React.createElement('Action',p); export const palette={light:{page:'#fff'},dark:{page:'#000'}};`,
    "e2ee-storage": `export const clearAccountE2eeData=id=>globalThis.__native.clearAccount(id);`,
    "event-packet-storage": `export const eventPacketStore={clear:()=>globalThis.__native.clearEvents()};`,
  };
  const output = await build({
    stdin: {
      contents: `export * from './src/auth-preparation.tsx'; export * from './src/trigger-auth.tsx'; export * from './src/sign-in.tsx'; export * from './src/account-compliance.tsx';`,
      resolveDir: root,
      loader: "tsx",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    jsx: "automatic",
    define: { __DEV__: "false" },
    plugins: [
      {
        name: "native-boundaries",
        setup(b) {
          b.onResolve({ filter: /^file:\/\// }, (args) => ({ path: args.path, external: true }));
          b.onResolve({ filter: /^(react|react\/jsx-runtime)$/ }, (args) => ({
            path:
              args.path === "react"
                ? reactURL
                : pathToFileURL(`${root}node_modules/react/jsx-runtime.js`).href,
            external: true,
          }));
          b.onResolve({ filter: /^expo-auth-session$/ }, () => ({
            path: "auth-session-entry",
            namespace: "fixture",
          }));
          b.onResolve({ filter: /.*/ }, (args) => {
            const name =
              args.path.match(
                /(?:^|\/)(foundations|e2ee-storage|event-packet-storage)\.tsx?$/,
              )?.[1] ?? args.path;
            if (mocks[name]) return { path: name, namespace: "fixture" };
          });
          b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
            contents:
              args.path === "auth-session-entry"
                ? `export {AuthRequest} from '${root}node_modules/expo-auth-session/src/AuthRequest.ts'; export {CodeChallengeMethod,Prompt,ResponseType} from '${root}node_modules/expo-auth-session/src/AuthRequest.types.ts';`
                : mocks[args.path],
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text + "\n//# sourceURL=trigger-native-entry.mjs").toString("base64")}`
  );
}

test("native screen + real Expo AuthRequest + local issuer: consent, PKCE, tokens, bearer deletion and cleanup", async () => {
  const f = await triggerFixture();
  let stored = null,
    eventClears = 0,
    browserCalls = 0,
    requestURL;
  const secureWrites = [],
    wipes = [],
    cleanup = [];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.__native = {
    read: async () => stored,
    write: async (key, value, options) => {
      secureWrites.push({ key, value, options });
      stored = value;
    },
    wipe: async (key, options) => {
      wipes.push({ key, options });
      stored = null;
    },
    clearAccount: async (id) => {
      cleanup.push(id);
    },
    clearEvents: async () => {
      eventClears++;
    },
    browser: async (url, redirect, options) => {
      browserCalls++;
      requestURL = new URL(url);
      assert.equal(redirect, "tv.tngo.app://auth/callback");
      assert.equal(options.preferEphemeralSession, true);
      return f.browser(url);
    },
  };
  let deletionResponse = { deleted: true, purgeAfter: "2027-02-01T00:00:00Z" };
  const nativeFetch = globalThis.fetch;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    if (req.url === "/api/account/delete") {
      assert.ok(req.headers.authorization === `Bearer ${JSON.parse(stored).accessToken}`);
      for (const name of ["cookie", "origin", "referer"])
        assert.equal(req.headers[name], undefined);
      assert.equal(JSON.parse(body).confirm, "DELETE");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(deletionResponse));
      return;
    }
    const result = await f.deps.send(f.config.issuer + req.url, {
      method: req.method,
      body,
      redirect: "error",
      credentials: "omit",
    });
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(await result.text());
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  globalThis.fetch = (url, init) => {
    assert.ok([f.config.issuer, "https://tngo.tv"].includes(new URL(url).origin));
    return nativeFetch(`http://127.0.0.1:${port}${new URL(url).pathname}`, init);
  };
  process.env.EXPO_PUBLIC_TRIGGER_ISSUER = f.config.issuer;
  process.env.EXPO_PUBLIC_TRIGGER_CLIENT_ID = f.config.clientId;
  process.env.EXPO_PUBLIC_TRIGGER_ORG_ID = f.config.orgId;
  process.env.EXPO_PUBLIC_TRIGGER_NATIVE_READY = "true";
  let auth,
    done = 0,
    renderer;
  const {
    TriggerAuthProvider,
    TriggerSignIn,
    useTriggerAuth,
    createAccountDeletionFlow,
    parseDeletionResult,
  } = await entries().catch(async (error) => {
    globalThis.fetch = nativeFetch;
    await new Promise((resolve) => server.close(resolve));
    throw error;
  });
  function Capture() {
    auth = useTriggerAuth();
    return React.createElement(TriggerSignIn, {
      onDone: () => {
        done++;
      },
    });
  }
  try {
    await act(async () => {
      renderer = TestRenderer.create(
        React.createElement(TriggerAuthProvider, null, React.createElement(Capture)),
      );
    });
    const action = (label) =>
      renderer.root.findAllByType("Action").find((node) => node.props.label === label);
    await act(async () => action("Create account").props.onPress());
    let checkbox = renderer.root.findByType("Pressable");
    assert.equal(checkbox.props.accessibilityState.checked, false);
    assert.equal(action("Continue to sign up").props.disabled, true);
    await act(async () => action("Continue to sign up").props.onPress());
    assert.equal(browserCalls, 0);
    await act(async () => checkbox.props.onPress());
    assert.equal(action("Continue to sign up").props.disabled, false);
    await act(async () => {
      action("Continue to sign up").props.onPress();
      await waitUntil(() => done === 1);
    });
    assert.equal(auth.isSignedIn, true);
    assert.equal(auth.userId, "trigger:synthetic-account-a");
    assert.equal(browserCalls, 1);
    assert.equal(done, 1);
    assert.equal(requestURL.searchParams.get("code_challenge_method"), "S256");
    assert.equal(requestURL.searchParams.get("response_type"), "code");
    assert.equal(requestURL.searchParams.get("prompt"), "create");
    assert.equal(
      requestURL.searchParams.get("scope"),
      `openid offline_access urn:zitadel:iam:user:resourceowner urn:zitadel:iam:org:id:${f.config.orgId}`,
    );
    assert.equal(requestURL.searchParams.get("screen_hint"), "signup");
    assert.equal(requestURL.searchParams.get("commsTermsAccepted"), "true");
    assert.match(requestURL.searchParams.get("state"), /^[a-f0-9]{64}$/);
    const codeRequest = f.calls.find((c) => c.path === "/token");
    const verifier = new URLSearchParams(codeRequest.init.body).get("code_verifier");
    assert.match(verifier, /^[A-Za-z0-9._~-]{43,128}$/);
    assert.equal(
      createHash("sha256").update(verifier).digest("base64url"),
      requestURL.searchParams.get("code_challenge"),
    );
    assert.equal(secureWrites.length, 1);
    assert.equal(secureWrites[0].options.keychainAccessible, 3);
    assert.ok(!/never-persist|15551234567|idToken|email|phone/.test(stored));
    const api = createTransport("https://tngo.tv", auth.getToken, globalThis.fetch, {
      accountDeletion: true,
    });
    const deletionFlow = () =>
      createAccountDeletionFlow(
        {
          requestDeletion: () =>
            api.request("/api/account/delete", parseDeletionResult, {
              method: "POST",
              body: { confirm: "DELETE" },
              idempotencyKey: "fixture-deletion",
              auth: "required",
            }),
          clearLocalData: () => __native.clearAccount(auth.userId),
        },
        auth.signOut,
        () => __native.clearEvents(),
      );
    deletionResponse = { deleted: true }; // No verified purge date.
    const invalid = deletionFlow();
    invalid.begin();
    await assert.rejects(invalid.confirm("DELETE"));
    assert.equal(invalid.phase(), "idle");
    assert.equal(auth.isSignedIn, true);
    assert.equal(wipes.length, 0);
    assert.equal(f.revoked.length, 0);
    deletionResponse = { deleted: false, pending: true, purgeAfter: "2027-02-01T00:00:00Z" };
    const pending = deletionFlow();
    pending.begin();
    await pending.confirm("DELETE");
    assert.equal(pending.phase(), "pending");
    assert.equal(auth.isSignedIn, true);
    assert.equal(wipes.length, 0);
    assert.equal(f.revoked.length, 0);
    deletionResponse = { deleted: true, purgeAfter: "2027-02-01T00:00:00Z" };
    const flow = deletionFlow();
    flow.begin();
    await act(async () => {
      await flow.confirm("DELETE");
    });
    assert.equal(flow.phase(), "done");
    assert.equal(auth.isSignedIn, false);
    assert.equal(stored, null);
    assert.ok(cleanup.includes("trigger:synthetic-account-a"));
    assert.ok(eventClears >= 1);
    assert.deepEqual(f.revoked.sort(), ["access_token", "refresh_token"]);
    assert.ok(wipes.every((item) => item.options.keychainAccessible === 3));
    // Fresh signup screen starts unchecked after remount.
    await act(async () => {
      renderer.unmount();
      renderer = TestRenderer.create(
        React.createElement(TriggerAuthProvider, null, React.createElement(Capture)),
      );
    });
    await act(async () => action("Create account").props.onPress());
    assert.equal(renderer.root.findByType("Pressable").props.accessibilityState.checked, false);
    // Exercise sign-in button handler, including onDone, with the real session controller.
    await act(async () => action("Back to sign in").props.onPress());
    await act(async () => {
      action("Continue to sign in").props.onPress();
      await waitUntil(() => done === 2);
    });
    assert.equal(done, 2);
    assert.equal(requestURL.searchParams.get("prompt"), "login");
    assert.equal(auth.isSignedIn, true);
    await act(async () => auth.signOut());
  } finally {
    await act(async () => renderer?.unmount());
    globalThis.fetch = nativeFetch;
    await new Promise((resolve) => server.close(resolve));
    delete globalThis.__native;
    for (const key of [
      "EXPO_PUBLIC_TRIGGER_ISSUER",
      "EXPO_PUBLIC_TRIGGER_CLIENT_ID",
      "EXPO_PUBLIC_TRIGGER_ORG_ID",
      "EXPO_PUBLIC_TRIGGER_NATIVE_READY",
    ])
      delete process.env[key];
  }
});

test("native callback registration preserves invitation restrictions and backup/privacy configuration", async () => {
  const app = JSON.parse(await readFile(new URL("../app.json", import.meta.url), "utf8")).expo;
  assert.deepEqual(app.scheme, ["tv.tngo.app", "tngo"]);
  assert.ok(
    app.plugins.some(
      (p) =>
        Array.isArray(p) && p[0] === "expo-secure-store" && p[1].configureAndroidBackup === true,
    ),
  );
  assert.equal(app.ios.privacyManifests.NSPrivacyAccessedAPITypes.length, 2);
  const { invitationWebURL } = await import("../src/invite-url.ts");
  assert.equal(invitationWebURL("tv.tngo.app://auth/callback?code=fixture&state=fixture"), null);
  assert.equal(invitationWebURL("tngo://auth/callback?code=fixture"), null);
});
