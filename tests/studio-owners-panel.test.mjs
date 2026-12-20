import { launchBrowser } from "./support/browser.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";

test("Studio owners panel refreshes membership and handles refused or unauthorized changes", async (t) => {
  const { outputFiles } = await build({
    stdin: {
      contents:
        'import React from "react"; import {createRoot} from "react-dom/client"; import {OwnersPanel} from "./app/studio/owners-panel"; createRoot(document.getElementById("root")).render(React.createElement(OwnersPanel));',
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    jsx: "automatic",
    loader: { ".css": "empty" },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const first = "clerk:user_1",
    second = "clerk:user_2";
  let owners = [{ accountUserId: first, status: "active", configured: true }];
  let deny = false;
  const changes = [];
  await page.route("http://localhost/**", async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname !== "/api/studio/owners")
      return route.fulfill({ contentType: "text/html", body: '<main id="root"></main>' });
    if (deny) return route.fulfill({ status: 403, json: { error: "STUDIO_OWNER_REQUIRED" } });
    if (request.method() === "GET") return route.fulfill({ json: { owners } });
    const { accountUserId: email } = request.postDataJSON();
    changes.push([request.method(), email]);
    if (request.method() === "POST")
      owners = [owners[0], { accountUserId: email, status: "active", configured: false }];
    else if (email === first)
      return route.fulfill({ status: 409, json: { error: "OWNER_SELF_REVOKE" } });
    else
      owners = owners.map((owner) =>
        owner.accountUserId === email ? { ...owner, status: "revoked" } : owner,
      );
    return route.fulfill({ json: { status: request.method() === "POST" ? "active" : "revoked" } });
  });
  await page.goto("http://localhost/studio");
  await page.addScriptTag({ content: outputFiles[0].text });
  const revoke = (email) =>
    page.getByRole("button", { name: "Revoke membership for " + email, exact: true });
  const confirm = (email) =>
    page.getByRole("button", { name: "Confirm revocation for " + email, exact: true });
  await revoke(first).waitFor();
  assert.equal(await revoke(first).isDisabled(), true);
  await page.getByLabel("Verified account ID").fill(second);
  await page.getByRole("button", { name: "Grant owner membership" }).click();
  await revoke(second).waitFor();
  assert.match(
    await page.getByRole("listitem").filter({ hasText: second }).innerText(),
    /Sign-in account not configured/,
  );
  await revoke(first).click();
  await confirm(first).click();
  await page.getByText("You cannot revoke your own membership.").waitFor();
  await page.getByRole("button", { name: "Cancel" }).click();
  await revoke(second).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  assert.deepEqual(changes, [
    ["POST", second],
    ["DELETE", first],
  ]);
  await revoke(second).click();
  await confirm(second).click();
  await page.getByText("revoked · Sign-in account not configured").waitFor();
  assert.equal(await revoke(first).isDisabled(), true);
  assert.deepEqual(changes.at(-1), ["DELETE", second]);
  deny = true;
  await page.getByRole("button", { name: "Refresh owners list" }).click();
  await page.getByRole("button", { name: "Retry owners list" }).waitFor();
  assert.equal(await page.getByRole("listitem").count(), 0);
  assert.equal(await page.getByLabel("Verified account ID").count(), 0);
});
