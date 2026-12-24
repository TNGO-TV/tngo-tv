import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { photoPage } from "./support/photo-page.mjs";

async function load(file, dependencies = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__enquiry_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...dependencies };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}

const domain = await load("lib/domain/tngo-enquiries.ts");
const Link = ({ children, ...props }) => React.createElement("a", props, children);
test("enquiry page validates initial intent and public CTAs preserve invited Studio entry", async () => {
  const { default: Enquire } = await load("app/enquire/page.tsx", {
    ...domain,
    AgeGateBoundary: () => null,
    layouts: {},
    EnquireFrame: (props) => React.createElement("section", { "data-intent": props.initialIntent }),
  });
  for (const intent of [
    "creator",
    "teaching",
    "advertising",
    "brand",
    "untrusted",
    ["brand"],
    undefined,
  ]) {
    const html = renderToStaticMarkup(await Enquire({ searchParams: Promise.resolve({ intent }) }));
    assert.ok(
      html.includes(
        `data-intent="${domain.resolveTngoEnquiryRoute(intent)?.intent ?? "advertising"}"`,
      ),
    );
  }
  const { default: Creators } = await load("app/creators/page.tsx", {
    ...photoPage,
    Link,
    CreatorBottomNav: () => null,
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    FrameFooter: () => null,
    CREATOR_SIGN_UP_PATH: "/creators/sign-up",
    getCreatorHomeRows: async () => ({ channels: [], films: [], stories: [], flares: [] }),
  });
  const creators = renderToStaticMarkup(await Creators());
  // Creator home (Figma 191:159) repeats one action, sign-up, under the title and at the foot; it continues into onboarding and review.
  assert.equal((creators.match(/href="\/creators\/sign-up"/g) ?? []).length, 2);
  assert.doesNotMatch(creators, /mailto:creators@|href="\/enquire/);
  const { default: Brands } = await load("app/brands/page.tsx", {
    ...photoPage,
    Link,
    DiscoveryFilter: () => null,
    getVerifiedFoundingBrandChannels: async () => [],
    getBrandMedia: async () => ({ tiles: [], stills: [] }),
    optimizedBrandLogo: () => ({ src: "" }),
  });
  const brands = renderToStaticMarkup(await Brands());
  // A manufacturer without an account starts with an enquiry; the member guide stays linked.
  assert.match(brands, /href="\/enquire\?intent=brand"/);
  assert.match(brands, /href="\/brand-channel-guide"/);
  assert.doesNotMatch(brands, /No published/);
  const guide = await readFile(
    new URL("../app/brand-channel-guide/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(guide, /brand-channel-guide|BrandChannelGuide|Brand channel/);
});

test("the Enquire frame is the live form: five fields, the team consent and Send message", async () => {
  const footer = { bindFooter: () => {} };
  const { EnquireFrame } = await load("app/enquire/enquire-frame.tsx", {
    ...photoPage,
    ...domain,
    ...footer,
    ...(await load("lib/domain/form-validation.ts")),
    useState: React.useState,
    useRef: React.useRef,
    useEffect: () => {},
  });
  const html = renderToStaticMarkup(
    React.createElement(EnquireFrame, {
      initialIntent: "brand",
    }),
  );
  for (const name of ["name", "replyEmail", "message", "link"])
    assert.match(html, new RegExp(`form="tngo-enquiry"[^>]*name="${name}"`), name);
  assert.match(html, /<select[^>]*form="tngo-enquiry"[^>]*name="intent"/);
  assert.ok(
    html.includes(domain.resolveTngoEnquiryRoute("brand").consent.replaceAll("&", "&amp;")),
    "the team consent is shown",
  );
  assert.match(
    html,
    /<input type="checkbox" form="tngo-enquiry" required="" name="consentConfirmed"/,
  );
  assert.equal(
    (html.match(/<button type="submit" form="tngo-enquiry"[^>]*>Send message<\/button>/g) ?? [])
      .length,
    1,
  );
  assert.doesNotMatch(html, /<header|>Sign in</, "the site header is the only header");
  assert.match(html, /Get a reference number/);
  assert.doesNotMatch(html, /Process copy|3 numbered steps/);
  assert.match(html, /name="website"/);
});
