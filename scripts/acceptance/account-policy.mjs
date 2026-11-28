// Focused prepared-flow acceptance only. No hosted policy, Clerk, database or network writes.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("../../", import.meta.url));
const scratch = resolve(root, ".sites-runtime/aa-policy");
await mkdir(scratch, { recursive: true });
process.env.TMPDIR = scratch;
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{AccountPolicyAcceptance,PolicySaveError}from'./app/account/policy-acceptance';import './app/globals.css';import './app/account/account.css';const root=createRoot(document.getElementById('root'));window.render=()=>root.render(<AccountPolicyAcceptance accountUserId={window.actor} presentation={window.presentation} reload={()=>{window.reloads++}} save={async submission=>{window.calls.push(submission);if(window.failure)throw new PolicySaveError(window.failure);if(window.pending)return new Promise(resolve=>{window.finish=resolve});return window.result}}/>);window.render();`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const presentation = {
  presentationId: "fixture-presentation",
  accountUserId: "clerk:fixture-one",
  templateVersion: "fixture-template",
  published: true,
  documents: [
    {
      documentKey: "terms",
      version: "fixture-v1",
      sha256: "a".repeat(64),
      title: "Terms of Use",
      action: "assent",
    },
    {
      documentKey: "privacy",
      version: "fixture-v1",
      sha256: "b".repeat(64),
      title: "Privacy & Cookies Policy",
      action: "acknowledge",
    },
  ],
};
const result = (p) => ({
  presentationId: p.presentationId,
  accountUserId: p.accountUserId,
  templateVersion: p.templateVersion,
  receipts: p.documents.map((d, i) => ({
    ...d,
    id: "fixture-receipt-" + i,
    recordedAt: "2026-09-21T12:00:00.000Z",
  })),
});
const results = [];
try {
  for (const width of [390, 1440]) {
    async function scenario(check, run) {
      const context = await browser.newContext({ viewport: { width, height: 900 } }),
        page = await context.newPage(),
        errors = [];
      page.setDefaultTimeout(10000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(
        ({ presentation, result }) => {
          window.presentation = presentation;
          window.actor = presentation.accountUserId;
          window.result = result;
          window.calls = [];
          window.reloads = 0;
        },
        { presentation, result: result(presentation) },
      );
      await context.route("**/*", async (r) => {
        const path = new URL(r.request().url()).pathname;
        if (path === "/fixture")
          return r.fulfill({
            contentType: "text/html",
            body: '<meta name="viewport" content="width=device-width,initial-scale=1"><div class="accountPage"><div class="accountCard" id="root"></div></div><link rel="stylesheet" href="/fixture.css"><script src="/fixture.js"></script>',
          });
        if (path === "/fixture.js" || path === "/fixture.css")
          return r.fulfill({
            contentType: path.endsWith(".js") ? "text/javascript" : "text/css",
            body: await readFile(resolve(scratch, path.slice(1))),
          });
        return r.abort();
      });
      try {
        await page.goto("http://127.0.0.1:5196/fixture");
        await page.getByRole("heading", { name: "Review your account policies" }).waitFor();
        const choices = async () => {
          await page.getByRole("checkbox").nth(0).check();
          await page.getByRole("checkbox").nth(1).check();
        };
        await run(page, choices);
        assert.deepEqual(errors, []);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        );
        results.push({ width, check, passed: true });
      } catch (e) {
        results.push({ width, check, passed: false, error: e.message, errors });
        process.exitCode = 1;
      } finally {
        await context.close();
      }
    }
    await scenario(
      "Fresh presentation has no inferred assent or tracking preference",
      async (p) => {
        assert.equal(await p.getByRole("checkbox").count(), 2);
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), false);
        assert.equal(await p.getByRole("checkbox").nth(1).isChecked(), false);
        assert.equal(await p.getByRole("button", { name: "Record my choices" }).isDisabled(), true);
        await p.getByRole("checkbox").nth(0).check();
        assert.equal(await p.getByRole("button", { name: "Record my choices" }).isDisabled(), true);
        assert.equal(await p.evaluate(() => window.calls.length), 0);
        assert.match(await p.getByRole("checkbox").nth(1).getAttribute("type"), /checkbox/);
        assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0);
        assert.equal(await p.evaluate(() => document.cookie), "");
      },
    );
    await scenario(
      "Exact version and hash links, separate explicit items, server-only receipt fields",
      async (p, choices) => {
        const href = await p.getByRole("link", { name: /Read Terms/ }).getAttribute("href");
        assert.equal(href, "/legal/terms?version=fixture-v1&sha256=" + "a".repeat(64));
        await choices();
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("status").waitFor();
        const calls = await p.evaluate(() => window.calls);
        assert.equal(calls.length, 1);
        assert.deepEqual(Object.keys(calls[0]).sort(), [
          "idempotencyKey",
          "items",
          "presentationId",
        ]);
        assert.equal(calls[0].items[0].confirmed, true);
        assert.equal(calls[0].items[1].action, "acknowledge");
        assert.equal(Object.hasOwn(calls[0], "accountUserId"), false);
        assert.equal(Object.hasOwn(calls[0], "recordedAt"), false);
        assert.equal(await p.getByRole("checkbox").count(), 0);
      },
    );
    await scenario(
      "Failed save retains choices and identical retry identity",
      async (p, choices) => {
        await choices();
        await p.evaluate(() => (window.failure = "UNAVAILABLE"));
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), true);
        await p.evaluate(() => (window.failure = null));
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("status").waitFor();
        const calls = await p.evaluate(() => window.calls);
        assert.deepEqual(calls[1], calls[0]);
      },
    );
    await scenario(
      "Session expiry clears choices and offers account sign-in",
      async (p, choices) => {
        await choices();
        await p.evaluate(() => (window.failure = "SESSION_REQUIRED"));
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), false);
        assert.equal(await p.getByRole("checkbox").nth(0).isDisabled(), true);
        assert.equal(
          await p
            .getByRole("link", { name: "Sign in to review your policies" })
            .getAttribute("href"),
          "/sign-in?return_to=%2Faccount",
        );
      },
    );
    await scenario(
      "Superseded presentation clears choices and requires explicit reload",
      async (p, choices) => {
        await choices();
        await p.evaluate(() => (window.failure = "PRESENTATION_CHANGED"));
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), false);
        await p.getByRole("button", { name: "Reload policy versions" }).click();
        assert.equal(await p.evaluate(() => window.reloads), 1);
      },
    );
    await scenario(
      "Pending request locks input; account switch rejects late former-account result",
      async (p, choices) => {
        await choices();
        await p.evaluate(() => (window.pending = true));
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("button", { name: "Recording choices…" }).waitFor();
        assert.equal(await p.getByRole("checkbox").nth(0).isDisabled(), true);
        await p.waitForFunction(() => typeof window.finish === "function");
        await p.evaluate(() => {
          window.actor = "clerk:fixture-two";
          window.presentation = { ...window.presentation, accountUserId: window.actor };
          window.render();
        });
        await p.getByRole("button", { name: "Record my choices" }).waitFor();
        await p.evaluate(() => window.finish(window.result));
        assert.equal(await p.getByRole("status").count(), 0);
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), false);
      },
    );
    await scenario(
      "Same presentation ID with changed document hash resets assent",
      async (p, choices) => {
        await choices();
        await p.evaluate(() => {
          window.presentation = {
            ...window.presentation,
            documents: window.presentation.documents.map((d) => ({ ...d, sha256: "c".repeat(64) })),
          };
          window.render();
        });
        await p.waitForFunction(() =>
          [...document.querySelectorAll("input")].every((i) => !i.checked),
        );
        assert.equal(await p.getByRole("button", { name: "Record my choices" }).isDisabled(), true);
      },
    );
    for (const defect of [
      "wrong-account",
      "wrong-hash",
      "wrong-template",
      "missing-receipt",
      "missing-time",
      "empty",
    ])
      await scenario("Unconfirmed response: " + defect, async (p, choices) => {
        await choices();
        await p.evaluate((defect) => {
          if (defect === "wrong-account") window.result.accountUserId = "clerk:other";
          if (defect === "wrong-template") window.result.templateVersion = "changed";
          if (defect === "wrong-hash") window.result.receipts[0].sha256 = "c".repeat(64);
          if (defect === "missing-receipt") window.result.receipts.pop();
          if (defect === "missing-time") delete window.result.receipts[0].recordedAt;
          if (defect === "empty") window.result = {};
        }, defect);
        await p.getByRole("button", { name: "Record my choices" }).click();
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("status").count(), 0);
        assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), true);
      });
    for (const defect of ["unpublished", "missing-template"])
      await scenario("Invalid presentation: " + defect, async (p) => {
        await p.evaluate((defect) => {
          if (defect === "unpublished") window.presentation.published = false;
          else delete window.presentation.templateVersion;
          window.render();
        }, defect);
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("checkbox").count(), 0);
        assert.equal(await p.evaluate(() => window.calls.length), 0);
      });
    await scenario(
      "Privacy acknowledgement cannot be presented as contractual assent",
      async (p) => {
        await p.evaluate(() => {
          window.presentation.documents[1].action = "assent";
          window.render();
        });
        await p.getByRole("alert").waitFor();
        assert.equal(await p.getByRole("checkbox").count(), 0);
        assert.equal(await p.evaluate(() => window.calls.length), 0);
      },
    );
    await scenario("Another account cannot use the supplied presentation", async (p) => {
      await p.evaluate(() => {
        window.actor = "clerk:other";
        window.render();
      });
      await p.getByRole("alert").waitFor();
      assert.equal(await p.getByRole("checkbox").count(), 0);
      assert.equal(await p.evaluate(() => window.calls.length), 0);
    });
    await scenario("Keyboard review and enlarged text retain readable choices", async (p) => {
      await p.getByRole("checkbox").nth(0).focus();
      await p.keyboard.press("Space");
      assert.equal(await p.getByRole("checkbox").nth(0).isChecked(), true);
      await p.evaluate(() => {
        const elements = [...document.querySelectorAll("h2,p,label,button,summary,legend")].map(
          (element) => ({ element, size: parseFloat(getComputedStyle(element).fontSize) }),
        );
        for (const { element, size } of elements) element.style.fontSize = size * 2 + "px";
      });
      await p.screenshot({ path: resolve(scratch, `review-${width}.png`), fullPage: true });
    });
  }
} finally {
  await browser.close();
  await writeFile(
    process.argv[2] || resolve(scratch, "results.json"),
    JSON.stringify(
      {
        baseline: "85d75253c08ad557d698b3206a480f24098c9e96",
        provenance:
          "Prepared unmounted account policy component. Synthetic actor/presentation and save adapter; all requests intercepted. No Clerk, HTTP acceptance handler, database persistence, immutable legal renderer, optional tracking implementation or hosted acceptance claimed.",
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
