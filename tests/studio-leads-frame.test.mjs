import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, useViewport, layout, load } from "./support/figma-layout-fixture.mjs";

test("Studio leads retains the approved empty rows and renders the complete owner-only table when populated", async () => {
  let allowed = false;
  let records = [];
  const { LeadsContent } = await load("app/studio/leads/leads-content.tsx", {
    ...bind,
    useViewport,
    layouts: await layout("studio--leads"),
    footerRoutes: {},
    Link: "a",
  });
  const { default: Page } = await load("app/studio/leads/page.tsx", {
    ...bind,
    LeadsContent,
    bindFooter: () => {},
    requireCustomerUser: async () => ({ email: "owner@fixture.invalid", accountUserId: "owner" }),
    ownerIdentityAllowed: () => allowed,
    notFound: () => {
      throw new Error("Not found");
    },
    getD1: () => ({
      prepare: () => ({
        bind: () => ({ first: async () => ({ allowed: 1 }) }),
        all: async () => ({ results: records }),
      }),
    }),
  });
  await assert.rejects(Page(), /Not found/);
  allowed = true;
  assert.match(renderToStaticMarkup(await Page()), /Email  \/  Kind  \/  Message/);
  records = Array.from({ length: 5 }, (_, i) => ({
    id: String(i),
    email: "inbox@fixture.invalid",
    kind: "course",
    message: "Record " + i,
    status: "received",
    email_status: "queued",
  }));
  const populated = renderToStaticMarkup(await Page());
  assert.match(populated, /<table>/);
  assert.match(populated, /Record 4/);
  assert.equal((populated.match(/<tbody>/g) ?? []).length, 1);
});
