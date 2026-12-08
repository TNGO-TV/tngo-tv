import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
function find(tree, predicate) {
  if (!React.isValidElement(tree)) return undefined;
  if (predicate(tree)) return tree;
  for (const child of React.Children.toArray(tree.props.children)) {
    const found = find(child, predicate);
    if (found) return found;
  }
}
const allAvailable = {
  available: true,
  routes: domain.TNGO_ENQUIRY_ROUTES.map((route) => ({ ...route, available: true })),
};

// Execute the actual component handlers with isolated React state, form values
// and fetch responses. No browser, Cloudflare binding or provider is contacted.
async function formFixture({
  initialIntent = "advertising",
  availability = allAvailable,
  post = async () => Response.json({ accepted: true, reference: "TNGO-TEST-12345678" }),
} = {}) {
  const states = [],
    refs = [],
    requests = [];
  let stateIndex = 0,
    refIndex = 0,
    effect,
    resets = 0;
  const form = {
    values: {
      name: "Synthetic Person",
      replyEmail: "synthetic@example.invalid",
      country: "",
      subject: "Synthetic idea",
      message: "A synthetic public enquiry for an isolated test.",
      website: "",
      companyId: "forged",
      teamId: "forged",
      routeId: "forged",
      intent: "forged",
    },
    reset() {
      resets++;
      this.values = {};
    },
  };
  const hooks = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [
        states[index],
        (next) => {
          states[index] = typeof next === "function" ? next(states[index]) : next;
        },
      ];
    },
    useRef(initial) {
      const index = refIndex++;
      return (refs[index] ??= { current: initial });
    },
    useEffect(callback) {
      effect ??= callback;
    },
  };
  const { TngoEnquiryForm } = await load("app/advertise/tngo-enquiry-form.tsx", {
    ...domain,
    ...hooks,
    FormData: class {
      constructor(source) {
        this.source = source;
      }
      get(name) {
        return this.source.values[name] ?? null;
      }
    },
    fetch: async (url, init) => {
      if (init?.method !== "POST") return Response.json(availability);
      const request = { url, ...init };
      requests.push(request);
      return post(request);
    },
  });
  function render() {
    stateIndex = 0;
    refIndex = 0;
    const tree = TngoEnquiryForm({ initialIntent, allowIntentSelection: true });
    form.values.consentConfirmed = find(tree, (node) => node.props.name === "consentConfirmed")
      .props.checked
      ? "yes"
      : null;
    return tree;
  }
  render();
  effect();
  await new Promise((resolve) => setImmediate(resolve));
  return {
    render,
    form,
    requests,
    get resets() {
      return resets;
    },
    html() {
      return renderToStaticMarkup(render());
    },
    select(intent) {
      find(render(), (node) => node.type === "select").props.onChange({
        target: { value: intent },
      });
    },
    consent(checked = true) {
      find(render(), (node) => node.props.name === "consentConfirmed").props.onChange({
        target: { checked },
      });
    },
    submit() {
      return find(render(), (node) => node.type === "form").props.onSubmit({
        preventDefault() {},
        currentTarget: form,
      });
    },
  };
}

test("each intent uses its own consent and sends only symbolic intent and public enquiry fields", async () => {
  for (const route of domain.TNGO_ENQUIRY_ROUTES) {
    const fixture = await formFixture({ initialIntent: route.intent });
    assert.ok(fixture.html().includes(route.consent.replaceAll("&", "&amp;")));
    assert.equal(
      find(fixture.render(), (node) => node.props.name === "consentConfirmed").props.checked,
      false,
    );
    fixture.consent();
    await fixture.submit();
    assert.equal(fixture.requests.length, 1);
    const payload = JSON.parse(fixture.requests[0].body);
    assert.equal(payload.intent, route.intent);
    assert.equal(payload.consentConfirmed, true);
    assert.deepEqual(
      Object.keys(payload).sort(),
      [
        "intent",
        "name",
        "replyEmail",
        "country",
        "subject",
        "message",
        "consentConfirmed",
        "website",
      ].sort(),
    );
    assert.equal(fixture.resets, 1);
    assert.match(fixture.html(), /Enquiry saved/);
    assert.match(
      fixture.html(),
      /does not confirm delivery to another system, an email, a booking or a publishing agreement/,
    );
    assert.equal(
      find(fixture.render(), (node) => node.props.name === "consentConfirmed").props.checked,
      false,
    );
  }
});

test("changing intent preserves entered details but requires fresh matching consent", async () => {
  const fixture = await formFixture({ initialIntent: "creator" });
  fixture.consent();
  fixture.select("teaching");
  assert.equal(fixture.form.values.subject, "Synthetic idea");
  assert.equal(fixture.resets, 0);
  assert.equal(
    find(fixture.render(), (node) => node.props.name === "consentConfirmed").props.checked,
    false,
  );
  assert.ok(fixture.html().includes(domain.resolveTngoEnquiryRoute("teaching").consent));
  await fixture.submit();
  assert.equal(fixture.requests.length, 0);
  assert.match(fixture.html(), /Confirm that TNGo may store and route this enquiry before sending/);
  fixture.consent();
  await fixture.submit();
  assert.equal(JSON.parse(fixture.requests[0].body).intent, "teaching");
});

test("missing route readiness stays closed while another ready intent remains selectable", async () => {
  const fixture = await formFixture({
    initialIntent: "creator",
    availability: {
      available: true,
      routes: [{ ...domain.resolveTngoEnquiryRoute("advertising"), available: true }],
    },
  });
  assert.equal(find(fixture.render(), (node) => node.type === "fieldset").props.disabled, true);
  assert.equal(find(fixture.render(), (node) => node.type === "select").props.disabled, false);
  fixture.consent();
  await fixture.submit();
  assert.equal(fixture.requests.length, 0);
  fixture.select("advertising");
  assert.equal(find(fixture.render(), (node) => node.type === "fieldset").props.disabled, false);
  assert.equal(
    find(fixture.render(), (node) => node.props.name === "consentConfirmed").props.checked,
    false,
  );
  const perIntent = await formFixture({
    initialIntent: "creator",
    availability: {
      available: false,
      routes: [{ ...domain.resolveTngoEnquiryRoute("creator"), available: true }],
    },
  });
  assert.equal(find(perIntent.render(), (node) => node.type === "fieldset").props.disabled, false);
  const missing = await formFixture({ availability: { available: true } });
  assert.equal(find(missing.render(), (node) => node.type === "fieldset").props.disabled, true);
});

test("failed retries reuse the same key and retain fields; a new intent receives a new key", async () => {
  const fixture = await formFixture({
    initialIntent: "creator",
    post: async () => Response.json({ error: "unavailable" }, { status: 503 }),
  });
  fixture.consent();
  await fixture.submit();
  await fixture.submit();
  assert.equal(fixture.requests.length, 2);
  assert.equal(
    fixture.requests[0].headers["idempotency-key"],
    fixture.requests[1].headers["idempotency-key"],
  );
  assert.equal(fixture.requests[0].body, fixture.requests[1].body);
  assert.equal(fixture.resets, 0);
  assert.equal(fixture.form.values.subject, "Synthetic idea");
  assert.match(fixture.html(), /Your entries are still here/);
  fixture.select("brand");
  fixture.consent();
  await fixture.submit();
  assert.notEqual(
    fixture.requests[2].headers["idempotency-key"],
    fixture.requests[0].headers["idempotency-key"],
  );
  assert.equal(JSON.parse(fixture.requests[2].body).intent, "brand");
});

test("an in-flight enquiry prevents duplicate submissions and intent changes", async () => {
  let release;
  const fixture = await formFixture({
    initialIntent: "creator",
    post: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  fixture.consent();
  const pending = fixture.submit();
  assert.equal(find(fixture.render(), (node) => node.type === "select").props.disabled, true);
  await fixture.submit();
  fixture.select("brand");
  assert.equal(fixture.requests.length, 1);
  assert.equal(find(fixture.render(), (node) => node.type === "select").props.value, "creator");
  release(Response.json({ accepted: true, reference: "TNGO-TEST-12345678" }));
  await pending;
});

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
    Link,
    CreatorBottomNav: () => null,
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    FrameFooter: () => null,
    CREATOR_SIGN_UP_PATH: "/creators/sign-up",
    ...(await load("app/creators/creator-rows.tsx", {})),
    getCreatorHomeRows: async () => ({ channels: [], films: [], stories: [], flares: [] }),
    FigmaLayoutView: (await import("./support/figma-layout-fixture.mjs")).FigmaLayoutView,
    layouts: await (await import("./support/figma-layout-fixture.mjs")).layout("creators"),
    ...(await (await import("./support/figma-layout-fixture.mjs")).creatorsBindings()),
  });
  const creators = renderToStaticMarkup(await Creators());
  // Creator home (Figma 191:159) repeats one action, sign-up, under the title and at the foot; it continues into onboarding and review.
  assert.equal((creators.match(/href="\/creators\/sign-up"/g) ?? []).length, 2);
  assert.doesNotMatch(creators, /mailto:creators@|href="\/enquire/);
  const figma = await import("./support/figma-layout-fixture.mjs");
  const { default: Brands } = await load("app/brands/page.tsx", {
    Link,
    DiscoveryFilter: () => null,
    getVerifiedFoundingBrandChannels: async () => [],
    getBrandMedia: async () => ({ tiles: [], stills: [] }),
    optimizedBrandLogo: () => ({ src: "" }),
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("brands"),
    ...(await figma.brandsBindings()),
  });
  const brands = renderToStaticMarkup(await Brands());
  // Approved opening contains signed brands only; onboarding remains on its existing dedicated route.
  assert.doesNotMatch(brands, /href="\/enquire|No published/);
  const guide = await readFile(
    new URL("../app/brand-channel-guide/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(guide, /brand-channel-guide|BrandChannelGuide|Brand channel/);
});

test("the Enquire frame is the live form: five fields, the team consent and Send enquiry", async () => {
  const figma = await import("./support/figma-layout-fixture.mjs");
  const footer = { bindFooter: () => {} };
  const { EnquireFrame } = await load("app/enquire/enquire-frame.tsx", {
    ...domain,
    ...figma.bind,
    ...footer,
    FigmaLayoutView: figma.FigmaLayoutView,
    useState: React.useState,
    useRef: React.useRef,
    useEffect: () => {},
  });
  const html = renderToStaticMarkup(
    React.createElement(EnquireFrame, {
      layouts: await figma.layout("enquire"),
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
    (html.match(/<button type="submit" form="tngo-enquiry"[^>]*>Send enquiry<\/button>/g) ?? [])
      .length,
    1,
  );
  assert.doesNotMatch(html, /<header|>Sign in</, "the site header is the only header");
  assert.match(html, /Keep your reference/);
  assert.doesNotMatch(html, /Process copy|3 numbered steps/);
  assert.match(html, /name="website"/);
});
