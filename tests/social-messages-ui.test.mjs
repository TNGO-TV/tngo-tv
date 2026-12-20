import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = readFileSync(new URL("../app/social/messages.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile(
  "messages.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const body = ast.statements
  .filter((n) => !ts.isImportDeclaration(n))
  .map((n) => n.getFullText(ast))
  .join("\n");
function componentModule(capability) {
  const exports = {};
  const deps = {
    React,
    ...React,
    useSearchParams: () => new URLSearchParams(),
    useSocialData: (path) => ({
      data: path === "e2ee" ? capability : { contacts: [], conversations: [] },
      error: "",
      reload() {},
    }),
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    Icon: ({ children }) => React.createElement("svg", { "aria-hidden": true }, children),
    ICONS: {},
    DataState: () => null,
    Avatar: () => null,
  };
  Function(
    "exports",
    ...Object.keys(deps),
    ts.transpileModule(body, {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
  )(exports, ...Object.values(deps));
  return exports;
}

test("unified workspace exposes accessible categories and unavailable capability without plaintext composer", () => {
  const { MessageView } = componentModule({ enabled: false });
  const html = renderToStaticMarkup(
    React.createElement(MessageView, { me: { id: "synthetic" }, initialFlare: null }),
  );
  for (const text of [
    "Device-encrypted messaging",
    "Encrypted Chats",
    "Event Rooms",
    "Legacy Archive",
    "+ New Chat",
    "+ New Group",
    "Security &amp; Devices",
    "Search conversations",
    "Encrypted messaging unavailable",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Enable in this browser|Send encrypted|<textarea|The relay holds/);
  assert.match(html, /disabled=""[^>]*>\+ New Chat/);
});

test("enabled capability initially prepares browser automatically with no raw enable prompt", () => {
  const { MessageView } = componentModule({ enabled: true, accountId: "synthetic" });
  const html = renderToStaticMarkup(
    React.createElement(MessageView, { me: { id: "synthetic" }, initialFlare: null }),
  );
  assert.match(html, /Preparing encrypted messaging/);
  assert.doesNotMatch(html, /Enable in this browser|Retry browser setup/);
  assert.match(source, /if \(!accountId \|\| stopped\) return/);
  assert.match(source, /await browserE2eeStore\(accountId\)/);
  assert.match(source, /await client.enroll\(\)/);
  assert.match(source, /request.onblocked/);
});

test("legacy entry is explicitly a read-only, nonencrypted archive and retains reporting", () => {
  const { MessageView } = componentModule({ enabled: false });
  const html = renderToStaticMarkup(
    React.createElement(MessageView, {
      me: { id: "synthetic" },
      peerId: "peer",
      initialFlare: "flare",
    }),
  );
  assert.match(html, /Legacy · Not encrypted/);
  assert.match(html, /Read-only archive/);
  assert.match(html, /Flare attachments are not supported/);
  assert.doesNotMatch(html, /<form|<textarea|Send encrypted/);
  assert.match(source, /type="message" id=\{message.id\}/);
  assert.match(source, /type="profile" id=\{m.id\}/);
  assert.doesNotMatch(source, /socialApi\("messages\/" \+ peerId, /);
});

test("only all-recipient acknowledgement evidence means Delivered; expiry/removal is unconfirmed", () => {
  const { encryptedDeliveryStatus: status } = componentModule(null);
  const message = { id: "m", conversationId: "g", senderDeviceId: "s" };
  const state = (headers) => ({
    protocolState: {
      outgoing: headers.map((header) => ({
        header: {
          kind: "sender-key",
          messageId: "m",
          conversationId: "g",
          senderDeviceId: "s",
          expiresAt: 200,
          ...header,
        },
      })),
    },
  });
  assert.equal(status(message, state([{}]), undefined, 100), "Queued");
  assert.equal(status(message, state([{ expiresAt: 90 }]), undefined, 100), "Unconfirmed");
  assert.equal(status(message, state([]), undefined, 100), "Unconfirmed");
  assert.equal(status(message, state([{ kind: "pairwise" }]), undefined, 100), "Unconfirmed");
  assert.equal(
    status(message, state([{ conversationId: "other" }]), undefined, 100),
    "Unconfirmed",
  );
  assert.equal(status(message, state([]), { expected: [], acknowledged: [] }, 100), "Unconfirmed");
  assert.equal(
    status(message, state([{}]), { expected: ["a", "b"], acknowledged: ["a"] }, 100),
    "Queued",
  );
  assert.equal(
    status(message, state([]), { expected: ["a", "b"], acknowledged: ["a"] }, 100),
    "Unconfirmed",
  );
  assert.equal(
    status(message, state([]), { expected: ["a", "b"], acknowledged: ["a", "b"] }, 100),
    "Delivered",
  );
  // Persisted delivery receipt inside encrypted protocolState survives reloads without overrideReceipt.
  assert.equal(
    status(
      message,
      {
        protocolState: {
          outgoing: [],
          delivery: { "g:s:m": { expected: ["a", "b"], acknowledged: ["a", "b"] } },
        },
      },
      undefined,
      100,
    ),
    "Delivered",
  );
});

test("fingerprints require explicit per-device confirmation; public rooms carry no private badge", () => {
  assert.match(source, /session.pin\(d, \(confirmations\[d.deviceId\] \?\? ""\).trim\(\)\)/);
  assert.match(source, /"Device verified"[\s\S]*"Confirm compared fingerprint"/);
  assert.match(source, /Public · Not private/);
  assert.match(source, /ready &&\s+session &&\s+visibleGroup\?\.kind !== "public"/);
  assert.match(source, /aria-label="Encrypted message"/);
  assert.match(source, /<dialog[\s\S]*onCancel=\{close\}/);
  assert.match(source, /element\?\.showModal\(\)/);
  assert.match(source, /7 days locally/);
  assert.match(source, /Add squad member/);
  assert.match(source, /Copy fingerprint/);
  assert.match(source, /Report encrypted message/);
  assert.match(source, /targetType: "encrypted_message"/);
});

test("message palette meets WCAG AA for text and focus indicators", () => {
  const luminance = (hex) => {
    const values = hex
      .match(/\w\w/g)
      .map((s) => parseInt(s, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  };
  for (const [ink, bg] of [
    ["141618", "ffffff"],
    ["111315", "c6d92c"],
    ["4b5700", "ffffff"],
    ["50575b", "ffffff"],
    ["50575b", "f5f6f4"],
  ]) {
    const a = luminance(ink),
      b = luminance(bg);
    assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, ink + "/" + bg);
  }
  const css = readFileSync(new URL("../app/social/social.css", import.meta.url), "utf8");
  const messaging = css.slice(css.indexOf("/* Unified messaging:"));
  assert.match(messaging, /font-family: "Barlow", sans-serif/);
  assert.match(messaging, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(messaging, /:focus-visible/);
});

// Opt-in integration check runs against the built real route and disposable D1.
// It reuses the existing test-only worker fixture; no production feature flag,
// Worker export, migration or configuration is changed.
if (process.env.TNGO_MESSAGES_BROWSER === "1") {
  test(
    "built messages: enrollment, failure, verified send, ACK, archive and responsive dialog",
    { timeout: 180000 },
    async (t) => {
      const { pathToFileURL } = await import("node:url");
      const { chromium } = await import("playwright");
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      const { mkdir } = await import("node:fs/promises");
      await mkdir("artifacts/unified-messages", { recursive: true });
      const { launchBrowser } = await import("./support/browser.mjs");
      const { AGE_COOKIE } = await import("../scripts/acceptance/rendered-pages-rules.mjs");
      const fixtureSource = readFileSync(
        new URL("./e2ee-messaging.test.mjs", import.meta.url),
        "utf8",
      );
      const fixtureAst = ts.createSourceFile(
        "fixture.mjs",
        fixtureSource,
        ts.ScriptTarget.Latest,
        true,
      );
      const fixtureDeclaration = fixtureAst.statements.find(
        (node) => ts.isFunctionDeclaration(node) && node.name?.text === "encryptedBrowserWorker",
      );
      assert.ok(fixtureDeclaration, "existing synthetic worker fixture is available");
      const fixtureFunction = fixtureDeclaration.getText(fixtureAst);
      const fixtureModule =
        `import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; import ts from ${JSON.stringify(pathToFileURL(process.cwd() + "/node_modules/typescript/lib/typescript.js").href)};\n` +
        fixtureFunction.replace(
          'new URL("..", import.meta.url)',
          JSON.stringify(new URL("..", import.meta.url).href),
        ) +
        "\nexport {encryptedBrowserWorker};";
      const { encryptedBrowserWorker } = await import(
        "data:text/javascript;base64," + Buffer.from(fixtureModule).toString("base64")
      );
      const { worker, entries } = await encryptedBrowserWorker();
      await worker.localDatabase
        .prepare(
          "INSERT INTO events(id,name,date,location,discipline,published,updated_at,updated_by) VALUES('event-ui','Synthetic Match','2027-01-01','Fixture','rifle',1,'2026-12-01','fixture')",
        )
        .run();
      t.after(() => worker.close());
      const browser = await launchBrowser(chromium);
      t.after(() => browser.close());
      const pages = [],
        errors = [];
      for (const entry of entries) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        await worker.configure(context, entry);
        await context.addCookies([
          { name: AGE_COOKIE, value: "1", url: worker.origin, sameSite: "Lax" },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on("pageerror", (e) => errors.push(e.message));
        pages.push(page);
        assert.equal((await page.goto(worker.origin + "/social/messages")).status(), 200);
        await page.getByRole("button", { name: "+ New Chat", exact: true }).waitFor();
        await page.waitForFunction(
          () =>
            !Array.from(document.querySelectorAll("button")).find(
              (b) => b.textContent === "+ New Chat",
            )?.disabled,
        );
        assert.equal(await page.getByText("Enable in this browser", { exact: true }).count(), 0);
      }
      const prints = [];
      for (const page of pages) {
        await page.getByRole("button", { name: "Security & Devices", exact: true }).click();
        const modal = page.getByRole("dialog", { name: "Security & Devices" });
        prints.push(await modal.locator("code").first().textContent());
        await page.keyboard.press("Escape");
        assert.equal(await page.getByRole("dialog").count(), 0);
      }
      await pages[0].getByRole("button", { name: "+ New Chat", exact: true }).click();
      await pages[0].getByLabel("Alpine Arms", { exact: true }).check();
      await pages[0].getByRole("button", { name: "Start encrypted DM", exact: true }).click();
      await pages[0].getByRole("heading", { name: "Alpine Arms", exact: true }).waitFor();
      await pages[1]
        .getByRole("button", { name: /Alpine Arms No messages on this browser/ })
        .click();
      for (let i = 0; i < 2; i++) {
        await pages[i]
          .getByLabel("Encrypted message", { exact: true })
          .fill("Waiting for explicit verification");
        assert.equal(
          await pages[i].getByRole("button", { name: "Send encrypted", exact: true }).isDisabled(),
          true,
        );
        await pages[i].getByRole("button", { name: "Security & Devices", exact: true }).click();
        const modal = pages[i].getByRole("dialog", { name: "Security & Devices" });
        if (i === 0) {
          await modal.getByLabel("Compared fingerprint", { exact: true }).fill("0".repeat(64));
          await modal
            .getByRole("button", { name: "Confirm compared fingerprint", exact: true })
            .click();
          await modal.getByRole("alert").waitFor();
          assert.equal(
            await modal.getByRole("button", { name: "Device verified", exact: true }).count(),
            0,
          );
        }
        await modal.getByLabel("Compared fingerprint", { exact: true }).fill(prints[1 - i]);
        await modal
          .getByRole("button", { name: "Confirm compared fingerprint", exact: true })
          .click();
        await modal.getByRole("button", { name: "Device verified", exact: true }).waitFor();
        await modal.getByRole("button", { name: "Close Security & Devices", exact: true }).click();
      }
      // Delay the recipient so sender acceptance cannot be mislabeled Delivered.
      let holdPull = true;
      await pages[1].route("**/api/social/e2ee", async (route) => {
        if (holdPull && route.request().postDataJSON()?.action === "pull")
          return route.fulfill({ json: { envelopes: [] } });
        return route.continue();
      });
      const message = "Synthetic unified encrypted message";
      await pages[0].getByLabel("Encrypted message", { exact: true }).fill(message);
      await pages[0].getByRole("button", { name: "Send encrypted", exact: true }).click();
      await pages[0].getByRole("log").getByText("Queued", { exact: true }).waitFor();
      assert.equal(
        await pages[0].getByRole("log").getByText("Delivered", { exact: true }).count(),
        0,
      );
      holdPull = false;
      await pages[1].getByRole("log").getByText(message, { exact: true }).waitFor();
      await pages[0].getByRole("log").getByText("Delivered", { exact: true }).waitFor();
      assert.equal(
        (
          await worker.localDatabase
            .prepare("SELECT count(*) AS n FROM social_messages WHERE body=?")
            .bind(message)
            .first()
        ).n,
        0,
      );
      for (const width of [390, 1440, 1920]) {
        await pages[0].setViewportSize({ width, height: 1000 });
        assert.equal(
          await pages[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          "page overflow at " + width,
        );
        await pages[0].screenshot({
          path: "artifacts/unified-messages/conversation-" + width + ".png",
        });
        const accessibility = await new AxeBuilder({ page: pages[0] })
          .include(".sx-messageWorkspace")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          accessibility.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
          [],
          "workspace accessibility at " + width,
        );
        await pages[0].getByRole("button", { name: "Security & Devices", exact: true }).click();
        const dialogAccessibility = await new AxeBuilder({ page: pages[0] })
          .include(".sx-messageDialog")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          dialogAccessibility.violations.map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target),
          })),
          [],
          "dialog accessibility at " + width,
        );
        await pages[0].screenshot({
          path: "artifacts/unified-messages/security-" + width + ".png",
        });
        assert.equal(
          await pages[0].getByRole("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
          true,
          "dialog overflow at " + width,
        );
        await pages[0].keyboard.press("Escape");
      }
      await pages[0].reload();
      await pages[0]
        .getByRole("button", { name: /Alpine Arms Synthetic unified encrypted message/ })
        .click();
      await pages[0].getByRole("log").getByText("Unconfirmed", { exact: true }).waitFor();
      await pages[0].getByRole("button", { name: "Legacy Archive", exact: true }).click();
      assert.equal(await pages[0].getByLabel("Encrypted message", { exact: true }).count(), 0);
      assert.equal(await pages[0].getByText(/not end-to-end encrypted/).count(), 1);
      await pages[0].getByRole("button", { name: "Event Rooms", exact: true }).click();
      await pages[0].getByText(/Public rooms are not private/).waitFor();
      await pages[0].getByLabel("Event", { exact: true }).selectOption("event-ui");
      await pages[0].getByRole("button", { name: "Create public event room", exact: true }).click();
      await pages[0].getByText("Public · Not private", { exact: true }).waitFor();
      assert.equal(await pages[0].getByText("End-to-end encrypted", { exact: true }).count(), 0);
      await pages[0].getByRole("button", { name: "Security & Devices", exact: true }).click();
      assert.equal(await pages[0].getByLabel("Compared fingerprint", { exact: true }).count(), 0);
      await pages[0].keyboard.press("Escape");
      await pages[0].getByRole("button", { name: "+ New Group", exact: true }).click();
      await pages[0].getByLabel("Group name", { exact: true }).fill("Synthetic squad");
      await pages[0].getByLabel("Alpine Arms", { exact: true }).check();
      await pages[0].getByRole("button", { name: "Create encrypted group", exact: true }).click();
      await pages[0].getByRole("heading", { name: "Synthetic squad", exact: true }).waitFor();
      await pages[0].getByText("End-to-end encrypted", { exact: true }).waitFor();
      await pages[0].getByLabel("Disappearing messages", { exact: true }).selectOption("24h");
      for (const width of [390, 1440, 1920]) {
        await pages[0].setViewportSize({ width, height: 1000 });
        if (width === 390)
          await pages[0]
            .getByRole("button", { name: "Back to conversations", exact: true })
            .click();
        await pages[0].screenshot({ path: "artifacts/unified-messages/inbox-" + width + ".png" });
        assert.equal(
          await pages[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          "inbox overflow at " + width,
        );
      }

      // Capability remains off in this context even though the synthetic fixture supports it.
      const disabled = await browser.newContext();
      await worker.configure(disabled, entries[0]);
      await disabled.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      const off = await disabled.newPage();
      let registrations = 0;
      await off.route("**/api/social/e2ee", async (route) => {
        if (route.request().method() === "POST") registrations++;
        return route.fulfill({ json: { enabled: false } });
      });
      await off.goto(worker.origin + "/social/messages");
      await off.getByText("Encrypted messaging is not enabled", { exact: false }).waitFor();
      assert.equal(registrations, 0);
      assert.equal(
        await off.evaluate(async () =>
          (await indexedDB.databases()).some((db) => db.name === "tngo-e2ee-v1"),
        ),
        false,
      );
      await disabled.close();
      const blocked = await browser.newContext();
      await worker.configure(blocked, entries[0]);
      await blocked.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      await blocked.addInitScript(() => {
        globalThis.fixtureOpenDatabase = IDBFactory.prototype.open;
        IDBFactory.prototype.open = () => {
          throw new Error("Synthetic storage blocked");
        };
      });
      const fail = await blocked.newPage();
      await fail.goto(worker.origin + "/social/messages");
      await fail.getByRole("button", { name: "Retry browser setup", exact: true }).waitFor();
      assert.equal(
        await fail.getByRole("button", { name: "+ New Chat", exact: true }).isDisabled(),
        true,
      );
      assert.equal(await fail.locator("textarea").count(), 0);
      await fail.evaluate(() => {
        IDBFactory.prototype.open = globalThis.fixtureOpenDatabase;
      });
      await fail.getByRole("button", { name: "Retry browser setup", exact: true }).click();
      await fail.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll("button")).find(
            (b) => b.textContent === "+ New Chat",
          )?.disabled,
      );
      await blocked.close();
      assert.deepEqual(errors, []);
    },
  );
}
