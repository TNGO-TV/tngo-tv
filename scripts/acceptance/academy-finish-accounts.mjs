import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../../", import.meta.url)),
  output = "/tmp/academy-finish-accounts";
await mkdir(output, { recursive: true });
await build({
  external: ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"],
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{AccountPanel,CustomerSession,SwitchAccountLink}from'./app/account/account-panel';import Activation from './app/activate/activation-form';import './app/globals.css';import './app/account/account.css';const root=createRoot(document.getElementById('root'));window.render=()=>root.render(window.activation?<Activation initialCode="ABCD1234"/>:<CustomerSession publishableKey="fixture"><AccountPanel mode={window.mode||'account'} returnTo={window.destination||'/course-studio'}/><SwitchAccountLink className="switch" returnTo="/course-studio"/></CustomerSession>);window.render();`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  jsx: "automatic",
  outfile: output + "/fixture.js",
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-sdk",
      setup(b) {
        b.onResolve({ filter: /^(@clerk\/react|next\/link)$/ }, (a) => ({
          path: a.path,
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          resolveDir: root,
          loader: "jsx",
          contents:
            a.path === "next/link"
              ? `import React from 'react';export default function Link(p){return <a {...p}/>}`
              : `import React from 'react';export const ClerkProvider=({children})=>children;export const useUser=()=>window.identity;export const useAuth=()=>{const identity=window.identity||{};const isLoaded=identity.isLoaded===true;const isSignedIn=isLoaded&&identity.isSignedIn===true&&Boolean(identity.user?.id);const userId=isSignedIn?identity.user.id:null;const sessionId=isSignedIn?(identity.sessionId||'fixture-session-'+userId):null;return{isLoaded,isSignedIn,userId,sessionId,getToken:async()=>sessionId?'fixture-token-'+sessionId:null};};export const useClerk=()=>({signOut:async options=>{window.signOutOptions=options;if(window.failSignOut)throw Error('fixture');}});export function SignIn(p){return <pre data-testid="sign-in">{JSON.stringify(p)}</pre>}export function SignUp(p){return <pre data-testid="sign-up">{JSON.stringify(p)}</pre>}`,
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
const user = (id) => ({
  isLoaded: true,
  isSignedIn: true,
  user: {
    id,
    fullName: "Fixture " + id,
    primaryEmailAddress: { emailAddress: id + "@tngo.test", verification: { status: "verified" } },
  },
});
try {
  for (const width of [390, 1440]) {
    async function scenario(
      name,
      run,
      {
        identity = user("one"),
        access = { accountType: "Viewer", workspaces: [] },
        activation = false,
      } = {},
    ) {
      const context = await browser.newContext({ viewport: { width, height: 900 } }),
        page = await context.newPage(),
        errors = [];
      let handle = (r) => r.fulfill({ json: access });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(
        ({ identity, activation }) => {
          window.identity = identity;
          window.activation = activation;
        },
        { identity, activation },
      );
      await context.route("**/*", async (r) => {
        const path = new URL(r.request().url()).pathname;
        if (path === "/fixture")
          return r.fulfill({
            contentType: "text/html",
            body: '<div id="root"></div><link rel="stylesheet" href="/fixture.css"><script src="/fixture.js"></script>',
          });
        if (path === "/fixture.js" || path === "/fixture.css")
          return r.fulfill({
            contentType: path.endsWith("js") ? "text/javascript" : "text/css",
            body: await readFile(output + path),
          });
        if (
          new URL(r.request().url()).hostname === "127.0.0.1" &&
          ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(path)
        )
          return r.fulfill({
            contentType: "font/ttf",
            body: await readFile(root + "public" + path),
          });
        if (path === "/api/account/access" || path === "/api/v1/device-authorizations/approve")
          return handle(r);
        return r.abort();
      });
      try {
        await page.goto("http://127.0.0.1:5195/fixture");
        await assertApprovedFixtureFonts(page);
        await run(page, (fn) => {
          handle = fn;
        });
        assert.deepEqual(errors, []);
        results.push({ width, check: name, passed: true });
      } catch (e) {
        results.push({ width, check: name, passed: false, error: e.message, errors });
        process.exitCode = 1;
      } finally {
        await context.close();
      }
    }
    await scenario("Viewer has library but no Studio workspace", async (p) => {
      await p.getByText("Viewer", { exact: true }).waitFor();
      assert.equal(await p.getByRole("link", { name: "Course Studio", exact: true }).count(), 0);
      await p.getByRole("link", { name: "My learning", exact: false }).waitFor();
    });
    await scenario(
      "Owner and instructor workspace links follow access response",
      async (p) => {
        await p.getByRole("link", { name: "Studio & operations" }).waitFor();
        assert.equal(
          await p.getByRole("link", { name: "Course Studio", exact: true }).getAttribute("href"),
          "/course-studio",
        );
      },
      {
        access: {
          accountType: "Platform owner",
          workspaces: [
            { label: "Studio & operations", href: "/studio" },
            { label: "Course Studio", href: "/course-studio" },
          ],
        },
      },
    );
    await scenario(
      "Malformed permissions recover visibly without granting workspace",
      async (p) => {
        await p.getByText("Account permissions are temporarily unavailable.").waitFor();
        await p.getByRole("button", { name: "Sign out", exact: true }).waitFor();
      },
      { access: { accountType: "Viewer" } },
    );
    await scenario("Failed logout and switch retain account and allow retry", async (p) => {
      await p.evaluate(() => (window.failSignOut = true));
      await p.getByRole("button", { name: "Sign out", exact: true }).click();
      await p.getByRole("alert").filter({ hasText: "Sign out could not" }).waitFor();
      assert.equal(
        await p.getByRole("button", { name: "Sign out", exact: true }).isDisabled(),
        false,
      );
      await p.getByRole("link", { name: "Switch account" }).click();
      await p.getByRole("alert").filter({ hasText: "Could not switch" }).waitFor();
      await p.evaluate(() => (window.failSignOut = false));
      await p.getByRole("button", { name: "Sign out", exact: true }).click();
      assert.deepEqual(await p.evaluate(() => window.signOutOptions), { redirectUrl: "/sign-in" });
    });
    await scenario(
      "Session change removes previous privileged navigation",
      async (p, handle) => {
        await p.getByRole("link", { name: "Course Studio", exact: true }).waitFor();
        handle((r) => r.fulfill({ json: { accountType: "Viewer", workspaces: [] } }));
        await p.evaluate((identity) => {
          window.identity = identity;
          window.render();
        }, user("two"));
        await p.getByText("Viewer", { exact: true }).waitFor();
        assert.equal(await p.getByRole("link", { name: "Course Studio", exact: true }).count(), 0);
      },
      {
        access: {
          accountType: "Instructor team member",
          workspaces: [{ label: "Course Studio", href: "/course-studio" }],
        },
      },
    );
    await scenario("Signup/sign-in and safe return-to SDK contract", async (p) => {
      for (const mode of ["sign-in", "sign-up"]) {
        await p.evaluate((mode) => {
          window.mode = mode;
          window.render();
        }, mode);
        const props = JSON.parse(await p.getByTestId(mode).innerText());
        assert.equal(props.routing, "hash");
        assert.equal(props.forceRedirectUrl, "/course-studio");
        assert.ok((props.signInUrl || props.signUpUrl).includes("return_to=%2Fcourse-studio"));
      }
      await p.evaluate(() => {
        window.destination = "/activate?code=ABCD1234";
        window.render();
      });
      assert.equal(
        JSON.parse(await p.getByTestId("sign-up").innerText()).forceRedirectUrl,
        "/activate?code=ABCD1234",
      );
      await p.evaluate(() => {
        window.destination = "https://attacker.invalid";
        window.render();
      });
      assert.equal(
        JSON.parse(await p.getByTestId("sign-up").innerText()).forceRedirectUrl,
        "/account",
      );
    });
    await scenario(
      "Loading and signed-out states are actionable",
      async (p) => {
        await p.getByText("Loading your account…").waitFor();
        await p.evaluate(() => {
          window.identity = { isLoaded: true, isSignedIn: false };
          window.render();
        });
        await p.getByTestId("sign-in").waitFor();
      },
      { identity: { isLoaded: false, isSignedIn: false } },
    );
    await scenario(
      "Activation rejects unconfirmed success and retains code",
      async (p, handle) => {
        handle((r) => r.fulfill({ json: {} }));
        await p.getByRole("button", { name: "Approve television" }).click();
        await p.getByRole("alert").filter({ hasText: "Approval could not be confirmed" }).waitFor();
        assert.equal(await p.getByLabel("Television code").inputValue(), "ABCD-1234");
      },
      { activation: true },
    );
    await scenario(
      "Activation locks pending code and recovers from network failure",
      async (p, handle) => {
        let pending;
        handle((r) => {
          pending = r;
        });
        await p.getByRole("button", { name: "Approve television" }).click();
        await p.getByRole("button", { name: "Approving…" }).waitFor();
        assert.equal(await p.getByLabel("Television code").isDisabled(), true);
        while (!pending) await p.waitForTimeout(10);
        await pending.abort();
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByLabel("Television code").isDisabled(), false);
      },
      { activation: true },
    );
  }
} finally {
  await browser.close();
  await writeFile(
    process.argv[2] || output + "/results.json",
    JSON.stringify(
      {
        provenance:
          "Actual account/activation React components; fully intercepted network and synthetic Clerk hooks. SDK props verified; provider recovery, authentication and logout not claimed.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed),
    }),
  );
}

async function assertApprovedFixtureFonts(page) {
  const loaded = await page.evaluate(async () => {
    const requests = [
      { family: "Inter", font: "400 16px Inter" },
      { family: "Barlow Condensed", font: '600 32px "Barlow Condensed"' },
    ];
    const groups = await Promise.all(
      requests.map(async ({ family, font }) => ({
        family,
        faces: [...(await document.fonts.load(font))].map((face) => ({
          family: face.family.replace(/^['"]|['"]$/g, ""),
          status: face.status,
        })),
      })),
    );
    await document.fonts.ready;
    return groups.every(
      (group) =>
        group.faces.length > 0 &&
        group.faces.every((face) => face.family === group.family && face.status === "loaded"),
    );
  });
  assert.ok(loaded, "Both approved font faces must load before fixture geometry or screenshots.");
}
