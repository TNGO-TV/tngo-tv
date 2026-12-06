import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import * as figma from "./support/figma-layout-fixture.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__settings_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = { React, ...deps };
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
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const user = {
  id: "user_1",
  fullName: "Pat Shooter",
  username: "pat",
  primaryEmailAddress: { emailAddress: "pat@tngo.test" },
  totpEnabled: false,
};
const data = {
  scope: "s",
  privacy: "private",
  comments: "everyone",
  notifications: { email: true, follow: false },
  blocks: [],
};
const settings = (over = {}) => ({
  user,
  isLoaded: true,
  isSignedIn: true,
  userId: "user_1",
  current: { bio: "", socialAvailable: true },
  data,
  busy: false,
  confirm: "",
  notice: "",
  showBlocks: false,
  setShowBlocks() {},
  deletionDialog: { current: null },
  setConfirmation() {},
  preferences() {},
  manageProfile() {},
  save() {},
  unblock() {},
  remove() {},
  cancel() {},
  signOutNow() {},
  setBio() {},
  openDeletion() {},
  retry() {},
  ...over,
});

test("settings frame: email, password, the two checkboxes, Save changes, Sign out and the remaining settings below", async () => {
  const { SettingsFrame } = await load("app/account/settings/settings-frame.tsx", {
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("account--settings"),
    bindFooter: () => {},
    useAccountSettings: () => settings(),
    SettingsExtras: () =>
      React.createElement(
        "div",
        { "data-extras": "true" },
        "Notifications · Blocked accounts · Delete account",
      ),
  });
  const html = renderToStaticMarkup(React.createElement(SettingsFrame, { enabled: true }));
  assert.match(html, />pat@tngo\.test</);
  assert.match(html, />Change password</);
  assert.match(html, /aria-label="Email notifications" checked=""/);
  assert.match(html, /aria-label="Private profile" checked=""/);
  assert.match(html, /<button[^>]*aria-label="Save changes"/);
  assert.match(html, /<button[^>]*aria-label="Sign out"/);
  assert.match(html, /data-extras="true"/);
  assert.match(html, /aria-label="Additional account settings" tabindex="0"/i);
  const signedOut = renderToStaticMarkup(
    React.createElement(
      (
        await load("app/account/settings/settings-frame.tsx", {
          ...figma.bind,
          FigmaLayoutView: figma.FigmaLayoutView,
          layouts: await figma.layout("account--settings"),
          bindFooter: () => {},
          useAccountSettings: () => settings({ isSignedIn: false, user: null, data: null }),
          SettingsExtras: () => null,
        })
      ).SettingsFrame,
      { enabled: true },
    ),
  );
  assert.match(signedOut, /href="\/sign-in\?return_to=%2Faccount%2Fsettings"/);
  assert.doesNotMatch(signedOut, /pat@tngo/);
  assert.doesNotMatch(signedOut, />Sign out</);
  assert.doesNotThrow(() =>
    renderToStaticMarkup(React.createElement(SettingsFrame, { enabled: false })),
  );
});

test("settings keep the approved frame and disable writes when sign-in is unavailable", async () => {
  const { SettingsFrame } = await load("app/account/settings/settings-frame.tsx", {
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("account--settings"),
    bindFooter: () => {},
    useAccountSettings: () => assert.fail("Mounted a provider-dependent hook"),
  });
  const html = renderToStaticMarkup(React.createElement(SettingsFrame, { enabled: false }));
  assert.match(html, /Account access is unavailable/);
  assert.match(html, /aria-label="Save changes"[^>]*disabled/);
  assert.match(html, /href="\/sign-in\?return_to=%2Faccount%2Fsettings"/);
});

test("community frame: display name, chosen interests, the editable interest picker and the review status", async () => {
  const limits = await load("lib/domain/content-limits.ts");
  const domain = await load("lib/domain/community-profile.ts", limits);
  const deps = (member, review) => ({
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    bindFooter: () => {},
    Link: ({ href, children }) => React.createElement("a", { href }, children),
    COMMUNITY_INTERESTS: domain.COMMUNITY_INTERESTS,
    useCommunityProfile: () => member,
    useCommunityVerification: () => review,
  });
  const layouts = await figma.layout("account--community");
  const member = {
    profile: { displayName: "Pat", bio: "", interests: ["hunting"], version: 1 },
    setProfile() {},
    message: "",
    busy: false,
    signedOut: false,
    conflict: false,
    reloadProfile() {},
    save() {},
  };
  const review = {
    verification: { status: "pending" },
    copy: { title: "Your request is with TNGO.", detail: "Your identity review is pending." },
    canRequest: false,
    busy: false,
    signedOut: false,
    message: "",
    load() {},
    requestReview() {},
  };
  const { CommunityFrame } = await load("app/account/community/community-frame.tsx", {
    ...limits,
    ...deps(member, review),
    layouts,
  });
  const html = renderToStaticMarkup(React.createElement(CommunityFrame));
  assert.match(html, /aria-label="Display name"[^>]*value="Pat"/);
  assert.match(html, /class="communityFrameSummary">[^<]*[Hh]unting/);
  assert.match(
    html,
    /<button[^>]*popover[Tt]arget="community-profile-options"[^>]*aria-label="Edit interests and bio"/,
  );
  assert.match(html, /<section[^>]*id="community-profile-options"[^>]*popover="auto"/);
  assert.match(html, /popover[Tt]arget[Aa]ction="hide"[^>]*>Done</);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, domain.COMMUNITY_INTERESTS.length);
  assert.match(html, />Save profile</);
  assert.match(html, /Your request is with TNGO\. Your identity review is pending\./);
  assert.match(html, /<button[^>]*aria-label="Request verification"[^>]*disabled/);
  assert.doesNotMatch(html, /Verification status · 2 lines/);
  const out = await load("app/account/community/community-frame.tsx", {
    ...limits,
    ...deps(
      { ...member, profile: null, signedOut: true },
      { ...review, signedOut: true, copy: null },
    ),
    layouts,
  });
  const signedOut = renderToStaticMarkup(React.createElement(out.CommunityFrame));
  assert.equal(
    (signedOut.match(/href="\/sign-in\?return_to=%2Faccount%2Fcommunity"/g) ?? []).length,
    2,
  );
});

test("billing frame: one record per order (the record layer repeats), Your account and the creator subscription", async () => {
  const orders = Array.from({ length: 4 }, (_, i) => ({
    orderId: `o${i}`,
    title: `Course ${i}`,
    status: "paid",
    createdAt: "2026-11-0" + (i + 1) + "T10:00:00Z",
    amountMinor: 4900,
    refundedMinor: i === 1 ? 1000 : null,
    statusHref: `/academy/orders/o${i}`,
  }));
  const page = async (billing) =>
    load("app/account/billing/page.tsx", {
      ...figma.bind,
      FigmaLayoutView: figma.FigmaLayoutView,
      layouts: await figma.layout("account--billing"),
      bindFooter: () => {},
      CreatorSubscriptionPanel: () =>
        React.createElement("section", { "data-subscription": "true" }),
      requireCustomerUser: async () => ({ accountUserId: "u1" }),
      getD1: () => ({ withSession: () => ({}) }),
      getCustomerBillingHistory: billing,
    });
  const html = renderToStaticMarkup(
    await (await page(async () => ({ orders, hasMore: false }))).default(),
  );
  for (const order of orders) assert.ok(html.includes(`href="${order.statusHref}"`), order.orderId);
  assert.match(
    html,
    /Course 1  ·  Payment confirmed  ·  2 Nov 2026  ·  \$49\.00 \(\$10\.00 refunded\)/,
  );
  assert.match(html, /Course  ·  Status  ·  Date  ·  Amount/);
  assert.doesNotMatch(html, /[Tt]est order/);
  assert.match(html, /data-subscription="true"/);
  assert.match(html, /href="\/account"[^>]*>Your account</);
  const empty = renderToStaticMarkup(
    await (await page(async () => ({ orders: [], hasMore: false }))).default(),
  );
  assert.match(empty, /You have no course orders yet\./);
  const failed = renderToStaticMarkup(
    await (
      await page(async () => {
        throw new Error("down");
      })
    ).default(),
  );
  assert.match(failed, /Your billing history could not load\./);
});

test("templates frame: one record per template or channel, Open workspace and Manage my private profile", async () => {
  const workspaces = [
    {
      template: { kind: "personal", label: "Personal profile", visibility: "private" },
      channels: [],
      actions: [{ label: "Edit my private profile", href: "/account/community", mode: "edit" }],
    },
    {
      template: { kind: "brand", label: "Brand channel", visibility: "shared" },
      channels: [
        {
          id: "c1",
          name: "Archon Firearms",
          role: "Owner",
          actions: [
            { label: "Open Channel Studio", href: "/channel-studio?channel=archon", mode: "read" },
          ],
        },
      ],
      actions: [],
    },
  ];
  const { default: Page } = await load("app/account/templates/page.tsx", {
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("account--templates"),
    bindFooter: () => {},
    requireCustomerUser: async () => ({ email: "a@tngo.test", accountUserId: "u1" }),
    getPageTemplateWorkspaces: async () => workspaces,
  });
  const html = renderToStaticMarkup(await Page());
  assert.match(html, /Personal profile  ·  Private to you  ·  Edit my private profile/);
  assert.match(html, /Brand channel  ·  Shared page structure  ·  Archon Firearms \(Owner\)/);
  assert.match(
    html,
    /href="\/channel-studio\?channel=archon"[^>]*aria-label="Open Channel Studio"/,
  );
  assert.match(html, /href="\/account\/community"[^>]*aria-label="Manage my private profile"/);
  workspaces.length = 0;
  const empty = renderToStaticMarkup(await Page());
  assert.match(empty, /Page template  \/  Visibility  \/  Workspace/);
  assert.doesNotMatch(empty, /· value/);
  assert.doesNotMatch(empty, /class="figmaBoundList"/);
});
