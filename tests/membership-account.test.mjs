import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("membership management scopes invoices, cancellation and resumption to the signed-in account and waits for webhook confirmation", async (t) => {
  const f = await d1Fixture(t);
  const db = { ...f.db, withSession: () => f.db };
  const { CommerceError } = await loadD1Module("lib/domain/commerce-policy.ts");
  const origin = await loadD1Module("lib/server/request.ts");
  const input = await loadD1Module("lib/server/billing-input.ts", { CommerceError });
  let accountUserId = "account-a";
  f.raw
    .prepare("INSERT INTO memberships VALUES(?,?,?,?,?,?,?,?)")
    .run(accountUserId, "active", "2099-01-01", 0, "cus_A", "sub_A", 1, 1);
  const calls = [];
  const invoice = {
    object: "invoice",
    id: "in_A",
    number: "A",
    customer: "cus_A",
    subscription: "sub_A",
    created: 10,
    livemode: false,
    status: "paid",
    hosted_invoice_url: "https://invoice.stripe.com/i/private",
  };
  const service = await loadD1Module("lib/server/membership-account.ts", {
    getD1: () => db,
    getMembership: async () => ({
      active: true,
      periodEnd: "2099-01-01",
      cancelAtPeriodEnd: false,
    }),
    CommerceError,
    stripeRequest: async (path, init) => {
      calls.push(path);
      if (!init) {
        assert.match(path, /customer=cus_A&subscription=sub_A/);
        return { data: [invoice], has_more: false };
      }
      assert.equal(path, "/v1/subscriptions/sub_A");
      return {
        id: "sub_A",
        customer: "cus_A",
        livemode: false,
        cancel_at_period_end: init.body.get("cancel_at_period_end") === "true",
      };
    },
  });
  const route = await loadD1Module("app/api/account/subscription/membership/manage/route.ts", {
    ...input,
    ...service,
    CommerceError,
    getCustomerContext: () => ({ user: accountUserId ? { accountUserId } : null }),
    requireSameOrigin: origin.requireSameOrigin,
  });
  const post = (body, origin = "https://tngo.tv") =>
    route.POST(
      new Request("https://tngo.tv/api/account/subscription/membership/manage", {
        method: "POST",
        headers: { origin },
        body: JSON.stringify(body),
      }),
    );
  assert.deepEqual(
    (await (await route.GET()).json()).invoices.map((i) => i.id),
    ["in_A"],
  );
  accountUserId = "account-b";
  assert.deepEqual((await (await route.GET()).json()).invoices, []);
  assert.equal((await post({ action: "cancel", version: 1 })).status, 409);
  accountUserId = "account-a";
  assert.equal(
    (await post({ action: "cancel", version: 1 }, "https://fixture.invalid")).status,
    403,
  );
  assert.equal((await post({ action: "cancel", version: 1, account: "account-b" })).status, 400);
  assert.equal((await post({ action: "cancel", version: 1 })).status, 202);
  assert.equal(
    f.raw.prepare("SELECT cancel_at_period_end FROM memberships").get().cancel_at_period_end,
    0,
  );
  f.raw.exec("UPDATE memberships SET cancel_at_period_end=1,version=2");
  assert.equal((await post({ action: "resume", version: 1 })).status, 409);
  assert.equal((await post({ action: "resume", version: 2 })).status, 202);
  invoice.customer = "cus_foreign";
  assert.equal((await route.GET()).status, 503);
  accountUserId = null;
  assert.equal((await route.GET()).status, 401);
});

test("billing panel shows renewal or access end, the matching action and account invoices", async () => {
  const { readFile } = await import("node:fs/promises");
  const { default: ts } = await import("typescript");
  const { default: React } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const src = await readFile(
    new URL("../app/account/billing/membership-panel.tsx", import.meta.url),
    "utf8",
  );
  const key = crypto.randomUUID();
  const ast = ts.createSourceFile(
    "membership-panel.tsx",
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  let model, first;
  globalThis[key] = {
    React,
    useEffect: () => {},
    useState(initial) {
      if (first) {
        first = false;
        return [model, () => {}];
      }
      return [initial, () => {}];
    },
  };
  try {
    const js = ts.transpileModule(
      `const {React,useState,useEffect}=globalThis[${JSON.stringify(key)}];\n${body}`,
      {
        fileName: "membership-panel.tsx",
        compilerOptions: {
          jsx: ts.JsxEmit.React,
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText;
    const { default: Panel } = await import(
      "data:text/javascript;base64," + Buffer.from(js).toString("base64")
    );
    const render = (value) => {
      model = value;
      first = true;
      return renderToStaticMarkup(React.createElement(Panel));
    };
    const active = {
      status: "active",
      active: true,
      periodEnd: "2099-12-01",
      cancelAtPeriodEnd: false,
      invoices: [
        {
          id: "in_A",
          number: "A",
          date: "2026-11-01",
          status: "paid",
          url: "https://invoice.stripe.com/i/private",
        },
      ],
    };
    const ongoing = render(active);
    assert.match(ongoing, /Renewal date/);
    assert.match(ongoing, /Cancel at period end/);
    assert.match(ongoing, /href="https:\/\/invoice\.stripe\.com\/i\/private"/);
    const ending = render({ ...active, cancelAtPeriodEnd: true });
    assert.match(ending, /Access ends/);
    assert.match(ending, /Resume membership/);
    const empty = render({ status: null, active: false, invoices: [] });
    assert.match(empty, /Membership opens soon\./);
    assert.match(empty, /No invoices yet\./);
  } finally {
    delete globalThis[key];
  }
});
