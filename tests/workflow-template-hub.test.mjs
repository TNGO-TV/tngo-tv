import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createStudioTemplateDraft,
  listStudioTemplates,
} from "../lib/domain/studio-templates/index.js";

import { load } from "./support/figma-layout-fixture.mjs";

async function renderHub() {
  const { default: Page } = await load("app/studio/templates/page.tsx", {
    createStudioTemplateDraft,
    listStudioTemplates,
  });
  return renderToStaticMarkup(React.createElement(Page));
}

test("Studio tabs use client navigation and respect dirty editors", async () => {
  const guards = new Map();
  const browser = new EventTarget();
  let confirmations = 0;
  browser.confirm = () => {
    confirmations++;
    return false;
  };
  const { StudioNavigation } = await load("app/studio/studio-navigation.tsx", {
    usePathname: () => "/studio/brand-access",
    window: browser,
    Link: ({ href, onNavigate }) => {
      guards.set(href, onNavigate);
      return null;
    },
  });
  renderToStaticMarkup(React.createElement(StudioNavigation));
  for (const path of ["/studio", "/studio/accounts", "/studio/brand-access"]) {
    const navigation = new Event("navigate", { cancelable: true });
    guards.get(path)(navigation);
    assert.equal(navigation.defaultPrevented, false);
  }
  assert.equal(confirmations, 0);
  browser.addEventListener("beforeunload", (event) => event.preventDefault());
  const blocked = new Event("navigate", { cancelable: true });
  guards.get("/studio/accounts")(blocked);
  assert.equal(blocked.defaultPrevented, true);
  assert.equal(confirmations, 1);
  browser.confirm = () => true;
  const allowed = new Event("navigate", { cancelable: true });
  guards.get("/studio/accounts")(allowed);
  assert.equal(allowed.defaultPrevented, false);
});

test("the template catalogue draws its own page with no Figma frame or wireframe text", async () => {
  const html = await renderHub();
  assert.match(html, /<h1>Templates<\/h1>/);
  assert.doesNotMatch(html, /· value|characters per line|figma/i);
});

test("hub renders all approved templates with keyboard-native, initially closed guidance previews", async () => {
  const html = await renderHub();
  const cards = [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)].map(
    (match) => match[1],
  );
  assert.equal(cards.length, 9);
  assert.equal((html.match(/<details class="templatePreview"/g) ?? []).length, 9);
  assert.equal((html.match(/<section[^>]*class="templateArea"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /<details\b[^>]*\bopen(?:=|\s|>)/);
  for (const template of listStudioTemplates()) {
    const card = cards.find((value) => value.includes(`id="${template.id}-title"`));
    assert.ok(card, `${template.id} has a visible labeled card`);
    assert.ok(card.includes(template.label));
    assert.match(
      card,
      /<summary>Preview <span class="templateVisuallyHidden">[^<]+<\/span>guidance<\/summary>/,
    );
    assert.match(card, /Writing prompts/);
    for (const section of createStudioTemplateDraft(template.id).sections) {
      assert.ok(card.includes(section.title), `preview includes ${section.title}`);
    }
  }
  for (const id of ["creator-templates", "brand-templates", "academy-templates"]) {
    assert.ok(html.includes(`href="#${id}"`));
    assert.ok(html.includes(`id="${id}"`));
  }
});

test("Academy starts in Course Studio and the hub links to no external service", async () => {
  const html = await renderHub();
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
  const courseLinks = anchors.filter((match) => match[1].includes('href="/course-studio?'));
  assert.deepEqual(
    courseLinks.map((match) => /href="([^"]+)"/.exec(match[1])[1]),
    [
      "/course-studio?template=academy-programme",
      "/course-studio?template=academy-workshop",
      "/course-studio?template=academy-resource",
    ],
  );
  for (const link of courseLinks) assert.match(link[2], /Start in Course Studio/);
  assert.equal(anchors.filter((match) => match[1].includes("https://")).length, 0);
});

test("preview exposes guidance without creating forms, fake progress or publication actions", async () => {
  const html = await renderHub();
  assert.doesNotMatch(html, /<(?:form|input|textarea|button|iframe|script)\b/);
  assert.doesNotMatch(
    html,
    /\b(?:100%|learner count|total revenue|automatically saved|automatically published|single sign.on)\b/i,
  );
  assert.match(html, /Course publication follows the existing review process/);
  assert.equal((html.match(/The sections start empty/g) ?? []).length, 3);
});
