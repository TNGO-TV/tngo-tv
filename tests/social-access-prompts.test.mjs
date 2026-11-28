import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("Social responds to verification and membership denials without losing the draft", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {SocialAccessPrompts} from "./app/social/access-prompts";
        import {socialApi} from "./app/social/social-app";
        import {CommentsScreen} from "./app/social/community-screens";
        function submitFlare() {
          socialApi("flares", {status:"published", caption:"Flare"})
            .catch(e => document.querySelector("output").textContent = e.message);
        }
        createRoot(document.querySelector("main")).render(<><SocialAccessPrompts/>
          <CommentsScreen targetId="123" me={{id:"member"}}/>
          <button onClick={submitFlare}>Post Flare</button><output/></>);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    loader: { ".css": "empty" },
    write: false,
    jsx: "automatic",
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("https://tngo.tv/social", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  let status = 403,
    error = "VERIFICATION_REQUIRED";
  await page.route("https://tngo.tv/api/social/**", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({ json: { comments: [] } })
      : r.fulfill({ status, json: { error } }),
  );
  await page.goto("https://tngo.tv/social#flare-123");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const draft = page.getByRole("textbox");
  await draft.fill("Keep this draft");
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.count(), 0);
  for (const name of ["Post Flare", "Comment"]) {
    await page.getByRole("button", { name }).click();
    await dialog
      .getByText("Verify your membership to post Flares and comment.", { exact: true })
      .waitFor();
    assert.equal(
      await dialog.getByRole("link", { name: "Verify membership" }).getAttribute("href"),
      "/account/community",
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  error = "MEMBERSHIP_REQUIRED";
  for (const name of ["Comment", "Post Flare"]) {
    await page.getByRole("button", { name }).click();
    await dialog.getByRole("heading", { name: "Members only." }).waitFor();
    assert.equal(
      await dialog.getByRole("link", { name: "Join TNGO" }).getAttribute("href"),
      "/sign-up",
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await dialog.waitFor({ state: "hidden" });
  }
  for (const [ordinaryStatus, ordinaryError] of [
    [401, "VERIFICATION_REQUIRED"],
    [403, "FORBIDDEN"],
  ]) {
    status = ordinaryStatus;
    error = ordinaryError;
    await page.getByRole("button", { name: "Comment" }).click();
    await page.getByRole("alert").getByText(error.replaceAll("_", " "), { exact: true }).waitFor();
    assert.equal(await dialog.count(), 0);
  }
  assert.deepEqual(pageErrors, []);
  assert.equal(await draft.inputValue(), "Keep this draft");
});
