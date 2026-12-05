import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const domain = await load("lib/domain/page-templates.ts");
const { PAGE_TEMPLATES, pageTemplate, pageTemplateWorkspaces } = domain;
const channel = (type, role = "brand_editor", slug = type) => ({
  id: slug,
  slug,
  name: slug,
  channelType: type,
  role,
});
const principal = (channels) => ({ organizationId: "org_tngo", isOwner: false, channels });
const workspace = (rows, kind) => rows.find((row) => row.template.kind === kind);
test("five immutable shared structures include four Brand sections and private Personal controls", () => {
  assert.deepEqual(
    PAGE_TEMPLATES.map((row) => row.kind),
    ["brand", "creator", "instructor", "business", "personal"],
  );
  assert.deepEqual(
    pageTemplate("brand")
      .sections.slice(0, 4)
      .map((row) => row.id),
    ["featured", "instructional", "experiences", "flares"],
  );
  assert.equal(pageTemplate("personal").visibility, "private");
  assert.equal(pageTemplate("unknown"), null);
  assert.throws(() => PAGE_TEMPLATES[0].sections.push({ id: "arbitrary" }), TypeError);
  assert.throws(() => (PAGE_TEMPLATES[0].sections[0].title = "Changed"), TypeError);
});
test("ordinary account gets only its private profile, learning and enquiry controls", () => {
  const rows = pageTemplateWorkspaces({ brand: null, academy: null });
  assert.ok(rows.every((row) => row.channels.length === 0));
  assert.deepEqual(
    workspace(rows, "personal").actions.map((action) => action.href),
    ["/account/community", "/academy/library", "/account#account-security-heading"],
  );
  for (const row of rows.filter((row) => row.template.kind !== "personal"))
    assert.ok(row.actions.every((action) => action.mode === "enquiry"));
  assert.ok(!JSON.stringify(rows).includes("/studio/"));
});
test("Brand and Creator memberships do not grant teaching or another channel's editing", () => {
  const rows = pageTemplateWorkspaces({
    brand: principal([
      channel("manufacturer", "brand_editor", "brand-one"),
      channel("creator", "brand_viewer", "creator-one"),
    ]),
    academy: null,
  });
  assert.equal(workspace(rows, "instructor").channels.length, 0);
  assert.deepEqual(
    workspace(rows, "brand").channels.map((row) => row.id),
    ["brand-one"],
  );
  assert.ok(workspace(rows, "brand").channels[0].actions.some((action) => action.mode === "edit"));
  assert.deepEqual(
    workspace(rows, "creator").channels.map((row) => row.id),
    ["creator-one"],
  );
  assert.ok(
    workspace(rows, "creator").channels[0].actions.every((action) => action.mode === "read"),
  );
  assert.ok(
    workspace(rows, "brand").channels[0].actions.every((action) =>
      action.href.includes("channel=brand-one"),
    ),
  );
});
test("instructor actions require Academy scope and viewers cannot start a course", () => {
  const rows = pageTemplateWorkspaces({
    brand: principal([channel("instructor", "brand_admin", "unreviewed-teacher")]),
    academy: principal([channel("instructor", "brand_viewer", "teacher")]),
  });
  const teaching = workspace(rows, "instructor");
  assert.deepEqual(
    teaching.channels.map((row) => row.id),
    ["teacher"],
  );
  assert.deepEqual(teaching.channels[0].actions, [
    { label: "Open Course Studio", href: "/course-studio", mode: "read" },
  ]);
  const editor = workspace(
    pageTemplateWorkspaces({ brand: null, academy: principal([channel("instructor")]) }),
    "instructor",
  );
  assert.ok(
    editor.channels[0].actions.some(
      (action) => action.href === "/course-studio?template=academy-programme",
    ),
  );
});
test("foreign organisation, invalid role and malformed slug are rejected without a permission fallback", () => {
  const other = {
    ...principal([channel("manufacturer", "owner")]),
    organizationId: "org_other",
    isOwner: true,
  };
  assert.equal(
    workspace(pageTemplateWorkspaces({ brand: other, academy: null }), "brand").channels.length,
    0,
  );
  const rows = pageTemplateWorkspaces({
    brand: principal([
      channel("manufacturer", "superuser"),
      channel("manufacturer", "owner", "bad&channel=foreign"),
    ]),
    academy: null,
  });
  assert.equal(workspace(rows, "brand").channels.length, 0);
});
test("server resolves both scopes with the authenticated stable subject, not an email-only grant", async () => {
  const calls = [];
  const service = await load("lib/server/page-template-workspaces.ts", {
    ...domain,
    brandStudioAccessForEmail: async (...args) => {
      calls.push(["brand", ...args]);
      return principal([channel("creator")]);
    },
    academyStudioAccessForIdentity: async (...args) => {
      calls.push(["academy", ...args]);
      return null;
    },
  });
  const result = await service.getPageTemplateWorkspaces({
    email: "member@example.test",
    accountUserId: "clerk:member",
  });
  assert.deepEqual(calls, [
    ["brand", "member@example.test", "clerk:member"],
    ["academy", "member@example.test", "clerk:member"],
  ]);
  assert.equal(workspace(result, "creator").channels.length, 1);
  assert.equal(workspace(result, "instructor").channels.length, 0);
});
test("template sign-in return preserves the exact private route but does not allow sibling or external paths", async () => {
  const { safeAccountReturnTo, customerSignInPath } = await load("lib/auth/customer.ts", {
    PAYWALL_ENFORCED: false,
  });
  assert.equal(safeAccountReturnTo("/account/templates"), "/account/templates");
  assert.equal(safeAccountReturnTo("/account/billing"), "/account/billing");
  assert.equal(
    customerSignInPath("/account/templates"),
    "/sign-in?return_to=%2Faccount%2Ftemplates",
  );
  for (const value of [
    "/account/billing-evil",
    "/account/billing/foreign",
    "/account/templates-evil",
    "/account/templates/foreign",
    "//evil.test/account/templates",
    "https://evil.test/account/templates",
  ])
    assert.equal(safeAccountReturnTo(value), "/account");
});
