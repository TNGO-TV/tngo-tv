import { fixtureRequire } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import ts from "typescript";
import { studiosFixture } from "./helpers/studios-fixture.mjs";

test("a signed-out Follow returns to the same channel and completes exactly once for the signed-in account", async () => {
  const f = await studiosFixture();
  try {
    const slug = "hardy-rifles",
      storage = new Map(),
      writes = [],
      redirects = [];
    let user = null;
    const api = await f.route("app/api/account/brands/[slug]/follow/route.ts", {
      getCustomerContext: () => (user ? { user } : null),
    });
    const browser = {
      location: { assign: (path) => redirects.push(path) },
      sessionStorage: {
        getItem: (key) => storage.get(key),
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
      },
    };
    const client = {
      ...React,
      useRef: (current) => ({ current }),
      useState: (initial) => [initial, () => {}],
      useEffect: (effect) => effect(),
      useLayoutEffect: (effect) => effect(),
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    };
    const source = await readFile("app/brands/brand-follow.tsx", "utf8");
    const { outputText } = ts.transpileModule(source, {
      fileName: "brand-follow.tsx",
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    const context = {
      exports: {},
      AbortController,
      window: browser,
      require: fixtureRequire(
        (name) =>
          name === "react"
            ? client
            : name === "react/jsx-runtime"
              ? { jsx: React.createElement }
              : {
                  customerSessionAccountId: () => user?.accountUserId ?? null,
                  subscribeCustomerSession: () => () => {},
                },
        "app/brands/brand-follow.tsx",
      ),
      fetch: async (endpoint, options) => {
        const method = options.method ?? "GET";
        if (method === "PUT") writes.push(endpoint);
        return api[method](
          new Request("https://tngo.local" + endpoint, {
            method,
            headers: { origin: "https://tngo.local" },
          }),
          { params: Promise.resolve({ slug: endpoint.split("/").at(-2) }) },
        );
      },
    };
    vm.runInNewContext(outputText, context);
    context.exports.BrandFollow({ slug }).props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(redirects, ["/sign-in?return_to=%2Fbrands%2Fhardy-rifles"]);
    user = { accountUserId: "trigger:user_follower" };
    context.exports.BrandFollow({ slug: "pof-usa" });
    context.exports.BrandFollow({ slug });
    await new Promise((resolve) => setImmediate(resolve));
    context.exports.BrandFollow({ slug });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(writes, Array(2).fill("/api/account/brands/hardy-rifles/follow"));
    assert.equal(storage.size, 0);
    const followed = f.raw
      .prepare(
        "SELECT c.slug FROM brand_channel_follows f JOIN channels c ON c.id = f.channel_id WHERE f.account_user_id = ?",
      )
      .all(user.accountUserId);
    assert.deepEqual(
      followed.map((row) => row.slug),
      [slug],
    );
  } finally {
    f.close();
  }
});
