import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/page-fixture.mjs";

test("Studio leads renders an owner-only operational table without customer contacts or enquiry text", async () => {
  let allowed = false;
  let records = [];
  const { LeadsContent } = await load("app/studio/leads/leads-content.tsx");
  const { default: Page } = await load("app/studio/leads/page.tsx", {
    LeadsContent,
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
  const empty = renderToStaticMarkup(await Page());
  assert.match(empty, /No one has asked about a course yet\./);
  assert.doesNotMatch(empty, /· value|figma/);
  records = Array.from({ length: 5 }, (_, i) => ({
    id: "application-" + i,
    account_user_id: i === 0 ? null : "trigger:applicant-" + i,
    email: "inbox@fixture.invalid",
    kind: "course",
    message: "Record " + i,
    status: "received",
    email_status: "queued",
  }));
  const populated = renderToStaticMarkup(await Page());
  assert.match(populated, /<table>/);
  assert.match(populated, /Application reference/);
  assert.match(populated, /Unbound account/);
  assert.match(populated, /trigger:applicant-4/);
  assert.match(populated, /application-4/);
  assert.match(populated, /received/);
  assert.match(populated, /queued/);
  assert.doesNotMatch(populated, /inbox@fixture\.invalid|Record [0-4]/);
  assert.equal((populated.match(/<tr>/g) ?? []).length, 6);
  assert.equal((populated.match(/<tbody>/g) ?? []).length, 1);
});
