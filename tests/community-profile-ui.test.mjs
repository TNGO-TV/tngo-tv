import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
const walk = (node) =>
  Array.isArray(node)
    ? node.flatMap(walk)
    : node && typeof node === "object"
      ? [node, ...walk(node.props?.children)]
      : node == null || typeof node === "boolean"
        ? []
        : [node];
const textOf = (tree) =>
  walk(tree)
    .filter((node) => ["string", "number"].includes(typeof node))
    .join(" ");
const element = (tree, type, predicate = () => true) =>
  walk(tree).find((node) => node?.type === type && predicate(node));

async function load(path, dependencies = {}) {
  const source = await readFile(new URL(path, root), "utf8");
  const file = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(file))
    .join("\n");
  const key = "__community_profile_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}

async function fixture() {
  const states = [],
    effects = [],
    requests = [];
  let cursor = 0,
    mounted = false,
    tree;
  const limits = await load("lib/domain/content-limits.ts");
  const domain = await load("lib/domain/community-profile.ts", limits);
  const component = await load("app/account/community/profile-form.tsx", {
    ...domain,
    h,
    Link: "a",
    AbortController,
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [
        states[index],
        (value) => {
          states[index] = typeof value === "function" ? value(states[index]) : value;
        },
      ];
    },
    useEffect(effect) {
      if (!mounted) effects.push(effect);
    },
    fetch: (url, options) =>
      new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
  });
  const cleanup = [];
  function render() {
    cursor = 0;
    tree = component.useCommunityProfile();
    if (!mounted) {
      mounted = true;
      cleanup.push(...effects.map((effect) => effect()));
    }
    return tree;
  }
  const flush = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    return render();
  };
  return {
    render,
    flush,
    requests,
    respond(index, data, status = 200) {
      if (data?.profile && !data.profileScope) data.profileScope = "a".repeat(64);
      requests[index].resolve({
        status,
        ok: status >= 200 && status < 300,
        json: async () => data,
      });
      return flush();
    },
    reject(index, error) {
      requests[index].reject(error);
      return flush();
    },
    get tree() {
      return tree;
    },
    close() {
      cleanup.forEach((fn) => fn?.());
    },
  };
}

// The hook behind the Community profile frame (app/account/community/community-frame.tsx).
test("an unresolved profile request exposes loading without a premature retry", async () => {
  const ui = await fixture();
  try {
    const state = ui.render();
    assert.equal(state.busy, true);
    assert.equal(state.profile, null);
    assert.equal(state.message, "");
    assert.equal(ui.requests[0].url, "/api/account/community-profile");
    assert.equal(ui.requests[0].options.cache, "no-store");
  } finally {
    ui.close();
  }
});

test("a completed response without a profile reports unavailable and retry can recover", async () => {
  const ui = await fixture();
  try {
    ui.render();
    await ui.respond(0, {});
    assert.equal(ui.tree.busy, false);
    assert.equal(ui.tree.profile, null);
    assert.match(ui.tree.message, /could not confirm your profile/);
    const pending = ui.tree.reloadProfile();
    ui.render();
    assert.equal(ui.tree.busy, true);
    await ui.respond(1, { profile: { displayName: "", bio: "", interests: [], version: 0 } });
    await pending;
    ui.render();
    assert.equal(ui.tree.profile.displayName, "");
    assert.equal(ui.tree.message, "");
    assert.equal(ui.tree.busy, false);
  } finally {
    ui.close();
  }
});

test("a completed request with an empty error cannot retain the loading state", async () => {
  const ui = await fixture();
  try {
    ui.render();
    await ui.reject(0, new Error(""));
    assert.equal(ui.tree.busy, false);
    assert.equal(ui.tree.profile, null);
    assert.equal(ui.tree.signedOut, false);
  } finally {
    ui.close();
  }
});

test("ordinary server failure keeps its error message and authentication failure keeps sign-in", async () => {
  const ui = await fixture(),
    signedOut = await fixture();
  try {
    ui.render();
    await ui.respond(0, {}, 503);
    assert.match(ui.tree.message, /profile is temporarily unavailable/);
    assert.equal(ui.tree.signedOut, false);
    signedOut.render();
    await signedOut.respond(0, {}, 401);
    assert.equal(signedOut.tree.signedOut, true);
    assert.equal(signedOut.tree.profile, null);
    assert.equal(signedOut.tree.busy, false);
  } finally {
    ui.close();
    signedOut.close();
  }
});

test("an account-switch response clears the previous private draft and requires a fresh load", async () => {
  const ui = await fixture();
  try {
    ui.render();
    await ui.respond(0, {
      profile: {
        displayName: "Private A draft",
        bio: "Private A biography",
        interests: [],
        version: 1,
      },
    });
    const pending = ui.tree.save({ preventDefault() {} });
    ui.render();
    assert.equal(ui.requests[1].options.headers["x-tngo-profile-scope"], "a".repeat(64));
    await ui.respond(
      1,
      { error: "PROFILE_ACCOUNT_CHANGED", message: "Your signed-in account changed." },
      409,
    );
    await pending;
    ui.render();
    assert.equal(ui.tree.profile, null);
    assert.doesNotMatch(JSON.stringify(ui.tree.profile), /Private A/);
    const loading = ui.tree.reloadProfile();
    ui.render();
    await ui.respond(2, {
      profile: { displayName: "", bio: "", interests: [], version: 0 },
      profileScope: "b".repeat(64),
    });
    await loading;
    ui.render();
    assert.equal(ui.tree.profile.displayName, "");
  } finally {
    ui.close();
  }
});

test("an unauthorized save removes the private draft even when the response is not a JSON envelope", async () => {
  const ui = await fixture();
  try {
    ui.render();
    await ui.respond(0, {
      profile: {
        displayName: "Private member",
        bio: "Private biography",
        interests: [],
        version: 1,
      },
    });
    const pending = ui.tree.save();
    ui.render();
    await ui.respond(1, null, 401);
    await pending;
    ui.render();
    assert.equal(ui.tree.profile, null);
    assert.equal(ui.tree.signedOut, true);
  } finally {
    ui.close();
  }
});

test("malformed successful save cannot report success or discard the current draft", async () => {
  const ui = await fixture();
  try {
    ui.render();
    await ui.respond(0, {
      profile: { displayName: "Keep this draft", bio: "", interests: [], version: 1 },
    });
    const pending = ui.tree.save();
    ui.render();
    await ui.respond(1, {
      profile: { displayName: "Broken response", bio: "", interests: null, version: 2 },
      profileScope: "a".repeat(64),
    });
    await pending;
    ui.render();
    assert.equal(ui.tree.profile.displayName, "Keep this draft");
    assert.match(ui.tree.message, /could not confirm your profile/);
    assert.doesNotMatch(ui.tree.message, /has been saved/);
  } finally {
    ui.close();
  }
});
