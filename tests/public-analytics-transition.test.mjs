import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("private-to-public navigation never resumes replay and public vitals omit identity and URL data", async (t) => {
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const bundle = await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {SiteAnalytics} from './app/analytics/site-analytics';
      const root=createRoot(document.querySelector('main'));window.renderAnalytics=()=>root.render(<SiteAnalytics/>);window.renderAnalytics();`,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    jsx: "automatic",
    bundle: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "offline-analytics",
        setup(b) {
          b.onResolve({ filter: /^(posthog-js|next\/navigation)$/ }, (args) => ({
            path: args.path,
            namespace: "fixture",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
            contents:
              args.path === "next/navigation"
                ? "export const usePathname=()=>window.location.pathname;"
                : `export default {init(key,options){window.configs.push(options)},register(){},has_opted_out_capturing(){return false},startSessionRecording(){window.resumes++},sessionRecordingStarted(){return true},stopSessionRecording(){window.stops++},capture(){}};`,
          }));
        },
      },
    ],
  });
  await page.route("https://fixture.invalid/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.goto("https://fixture.invalid/account");
  await page.evaluate(() => {
    window.configs = [];
    window.resumes = 0;
    window.stops = 0;
    window.requestIdleCallback = (callback) => setTimeout(callback, 0);
    window.cancelIdleCallback = (id) => clearTimeout(id);
    window.fetch = async () => ({
      ok: true,
      json: async () => ({
        enabled: true,
        projectKey: "phc_synthetic",
        host: "https://us.i.posthog.com",
        environment: "fixture",
      }),
    });
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.waitForFunction(() => window.configs.length === 1);
  await page.evaluate(() => {
    history.pushState({}, "", "/watch?private=canary#fragment");
    window.renderAnalytics();
  });
  await page.waitForFunction(() => window.configs.length === 2);
  const result = await page.evaluate(() => {
    const config = window.configs[1];
    const event = config.before_send({
      event: "$web_vitals",
      $set: { email: "synthetic@example.invalid" },
      properties: {
        $current_url: location.href,
        $ip: "192.0.2.1",
        $web_vitals_INP_target: "private-text",
        $web_vitals_INP_value: 50,
      },
    });
    return {
      resumes: window.resumes,
      stops: window.stops,
      disabled: config.disable_session_recording,
      profiles: config.person_profiles,
      event,
      click: config.before_send({ event: "$autocapture", properties: {} }),
    };
  });
  assert.equal(result.resumes, 0);
  assert.equal(result.stops, 1);
  assert.equal(result.disabled, true);
  assert.equal(result.profiles, "never");
  assert.equal(result.click, null);
  assert.equal(result.event.properties.$current_url, "https://fixture.invalid/watch");
  assert.equal(result.event.properties.$web_vitals_INP_value, 50);
  assert.equal(result.event.properties.$ip, undefined);
  assert.equal(result.event.properties.$web_vitals_INP_target, undefined);
  assert.equal(result.event.$set, undefined);

  // Opening private chats from a recorded page stops replay and never restarts it there.
  await page.evaluate(() => {
    history.pushState({}, "", "/account");
    window.renderAnalytics();
  });
  await page.waitForFunction(() => window.configs.length === 3);
  const before = await page.evaluate(() => ({ stops: window.stops, resumes: window.resumes }));
  await page.evaluate(() => {
    history.pushState({}, "", "/social/messages/member_1");
    window.renderAnalytics();
  });
  await page.waitForFunction(() => window.configs.length === 4);
  const chat = await page.evaluate(() => ({
    stops: window.stops,
    resumes: window.resumes,
    disabled: window.configs[3].disable_session_recording,
  }));
  assert.equal(chat.stops, before.stops + 1);
  assert.equal(chat.resumes, before.resumes);
  assert.equal(chat.disabled, true);
});

test("private chat pages and chat panels are excluded from session replay", async () => {
  const { privateConversationPage, ACCOUNT_TEXT_MASK } =
    await import("../lib/domain/product-analytics.ts");
  for (const path of ["/social/messages", "/social/messages/member_1"])
    assert.equal(privateConversationPage(path), true, path);
  for (const path of ["/social", "/social/messagesabout", "/account"])
    assert.equal(privateConversationPage(path), false, path);
  for (const name of [".sx-messageWorkspace", ".sx-messageDialog", ".sx-chatWidget"])
    assert.ok(ACCOUNT_TEXT_MASK.split(", ").includes(name), name);
});
