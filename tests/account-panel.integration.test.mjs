import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Execute the production component with controlled auth, requests, timers and
// React hooks. No provider calls or browser installation are needed to exercise
// retries, cleanup and identity changes. Browser layout remains a separate check.
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const file = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(file))
    .join("\n");
  const key = `__account_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
        jsxFragmentFactory: "Fragment",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const paths = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
const makeUser = (id = "user_a") => ({
  id,
  firstName: "Test",
  fullName: "Test Member",
  primaryEmailAddress: { emailAddress: `${id}@example.test`, verification: { status: "verified" } },
});
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
const Fragment = "fragment";
const stub = (name) => (props) => h(name, props);
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node !== "object") return [node];
  return [node, ...walk(node.props.children)];
}
const textOf = (node) =>
  walk(node)
    .filter((value) => typeof value === "string" || typeof value === "number")
    .join(" ");
const element = (tree, type, predicate = () => true) =>
  walk(tree).find((node) => node?.type === type && predicate(node));
const button = (tree, label) => element(tree, "button", (node) => textOf(node) === label);
const links = (tree) =>
  walk(tree)
    .filter((node) => node?.type === "a")
    .map((node) => node.props.href);
const viewer = () => ({ accountType: "Viewer", workspaces: [] });
const instructor = () => ({
  accountType: "Instructor team member",
  workspaces: [{ label: "Course Studio", href: "/course-studio" }],
});

async function harness(initial = {}) {
  let identity = { isLoaded: true, isSignedIn: true, user: makeUser(), ...initial };
  const state = [],
    effects = [],
    pendingEffects = [],
    requests = [],
    timers = new Map();
  let cursor = 0,
    timerId = 0,
    tree;
  let props = { mode: "account", returnTo: "/account" };
  let settingsOpened = 0;
  let signOut = async () => {};
  const useState = (initialValue) => {
    const index = cursor++;
    if (!(index in state))
      state[index] = typeof initialValue === "function" ? initialValue() : initialValue;
    return [
      state[index],
      (value) => {
        state[index] = typeof value === "function" ? value(state[index]) : value;
      },
    ];
  };
  const useEffect = (effect, deps) => {
    const index = cursor++;
    const previous = effects[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
      pendingEffects.push(() => {
        previous?.cleanup?.();
        effects[index] = { deps, cleanup: effect() };
      });
    }
  };
  const component = await load("app/account/account-panel.tsx", {
    ...paths,
    h,
    Fragment,
    useState,
    useEffect,
    createContext: (value) => ({ value, Provider: stub("context-provider") }),
    useContext: (context) => context.value,
    ClerkProvider: stub("clerk-provider"),
    SignIn: stub("sign-in"),
    SignUp: stub("sign-up"),
    useUser: () => identity,
    useAuth: () => ({
      sessionId: identity.isSignedIn ? (identity.sessionId ?? "session-a") : null,
    }),
    NewsletterPreferences: stub("newsletter-preferences"),
    useClerk: () => ({
      signOut: (options) => signOut(options),
      openUserProfile: () => {
        settingsOpened += 1;
      },
    }),
    setTimeout: (callback) => {
      const id = ++timerId;
      timers.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    AbortController,
    fetch: (url, options) =>
      new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
    captureProductEvent: () => {},
  });
  function expand(node) {
    if (Array.isArray(node)) return node.map(expand);
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  }
  function render() {
    cursor = 0;
    tree = expand(component.AccountPanel(props));
    pendingEffects.splice(0).forEach((run) => run());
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
    timers,
    component,
    setProps(value) {
      props = { ...props, ...value };
      return render();
    },
    setIdentity(value) {
      identity = { ...identity, ...value };
      return render();
    },
    response(index, data, status = 200) {
      requests[index].resolve({ ok: status >= 200 && status < 300, json: async () => data });
      return flush();
    },
    fail(index) {
      requests[index].reject(new Error("offline"));
      return flush();
    },
    click(label) {
      const target = button(tree, label);
      assert.ok(target, `Missing button: ${label}`);
      return target.props.onClick();
    },
    get tree() {
      return tree;
    },
    get settingsOpened() {
      return settingsOpened;
    },
    setSignOut(value) {
      signOut = value;
    },
    close() {
      effects.forEach((effect) => effect.cleanup?.());
    },
  };
}

test("account destinations stay usable on access failure and retry resolves real workspace permissions", async () => {
  const ui = await harness();
  try {
    assert.match(textOf(ui.render()), /Checking your account permissions/);
    assert.deepEqual(links(ui.tree), ["/academy/library", "/account/community"]);
    assert.equal(ui.requests[0].url, "/api/account/access");
    assert.equal(ui.requests[0].options.cache, "no-store");
    await ui.fail(0);
    assert.match(textOf(ui.tree), /temporarily unavailable/);
    assert.doesNotMatch(textOf(ui.tree), /Viewer|Platform owner|Instructor team member/);
    ui.click("Retry permissions");
    ui.render();
    assert.equal(ui.requests.length, 2);
    assert.equal(ui.requests[0].options.signal.aborted, true);
    assert.equal(button(ui.tree, "Retry permissions"), undefined);
    await ui.response(1, instructor());
    assert.match(textOf(ui.tree), /Instructor team member/);
    assert.ok(links(ui.tree).includes("/course-studio"));
  } finally {
    ui.close();
  }
});

test("permissions never leak across users, including a late previous-user request", async () => {
  const ui = await harness();
  try {
    ui.render();
    ui.setIdentity({ user: makeUser("user_b") });
    assert.equal(ui.requests[0].options.signal.aborted, true);
    await ui.response(1, viewer());
    await ui.response(0, instructor());
    assert.match(textOf(ui.tree), /Viewer/);
    assert.ok(!links(ui.tree).includes("/course-studio"));
    ui.setIdentity({ user: makeUser("user_c") });
    assert.doesNotMatch(textOf(ui.tree), /Viewer/);
    await ui.response(2, instructor());
    assert.ok(links(ui.tree).includes("/course-studio"));
    ui.setIdentity({ user: makeUser("user_d") });
    assert.ok(!links(ui.tree).includes("/course-studio"));
    assert.match(textOf(ui.tree), /Checking your account permissions/);
  } finally {
    ui.close();
  }
});

test("a stalled request offers retry and its late result cannot replace the retry", async () => {
  const ui = await harness();
  try {
    ui.render();
    for (const callback of [...ui.timers.values()]) callback();
    ui.render();
    assert.ok(button(ui.tree, "Retry permissions"));
    ui.click("Retry permissions");
    ui.render();
    await ui.response(0, instructor());
    assert.match(textOf(ui.tree), /Checking your account permissions/);
    assert.ok(!links(ui.tree).includes("/course-studio"));
    await ui.response(1, viewer());
    assert.match(textOf(ui.tree), /Viewer/);
  } finally {
    ui.close();
  }
});

test("malformed and external workspace destinations fail closed with retry", async () => {
  const ui = await harness();
  try {
    ui.render();
    for (const payload of [
      null,
      { accountType: "", workspaces: [] },
      { accountType: "Viewer", workspaces: [{ label: "Other", href: "https://example.test" }] },
      { accountType: "Viewer", workspaces: [{ label: "Admin", href: "/api/admin" }] },
    ]) {
      await ui.response(ui.requests.length - 1, payload);
      assert.ok(button(ui.tree, "Retry permissions"));
      assert.deepEqual(links(ui.tree), ["/academy/library", "/account/community"]);
      ui.click("Retry permissions");
      ui.render();
    }
  } finally {
    ui.close();
  }
});

test("loading and signed-out states make no access calls and preserve validated auth return destinations", async () => {
  const ui = await harness({ isLoaded: false, isSignedIn: false, user: null });
  try {
    assert.match(textOf(ui.render()), /Loading your account/);
    assert.equal(ui.requests.length, 0);
    ui.setProps({ returnTo: "/activate?code=ABC123" });
    ui.setIdentity({ isLoaded: true });
    const signedOut = element(ui.tree, "sign-in");
    assert.equal(signedOut.props.forceRedirectUrl, "/activate?code=ABC123");
    assert.equal(signedOut.props.signUpForceRedirectUrl, "/activate?code=ABC123");
    assert.equal(signedOut.props.signUpUrl, "/sign-up?return_to=%2Factivate%3Fcode%3DABC123");
    for (const mode of ["sign-in", "sign-up", "account"]) {
      ui.setProps({ mode, returnTo: "//outside.example" });
      assert.equal(
        element(ui.tree, mode === "sign-up" ? "sign-up" : "sign-in").props.forceRedirectUrl,
        "/account",
      );
    }
    assert.equal(ui.requests.length, 0);
  } finally {
    ui.close();
  }
});

test("email verification uses provider settings and sign-out errors leave a usable retry", async () => {
  const user = makeUser();
  user.primaryEmailAddress.verification.status = "unverified";
  const ui = await harness({ user });
  try {
    ui.render();
    ui.click("Verify email");
    assert.equal(ui.settingsOpened, 1);
    ui.click("Account settings");
    assert.equal(ui.settingsOpened, 2);
    ui.setSignOut(async () => {
      throw new Error("offline");
    });
    await ui.click("Sign out");
    ui.render();
    assert.match(textOf(ui.tree), /Sign out could not be completed/);
    assert.equal(button(ui.tree, "Sign out").props.disabled, false);
    let redirect;
    ui.setSignOut(async (options) => {
      redirect = options.redirectUrl;
    });
    await ui.click("Sign out");
    ui.render();
    assert.equal(redirect, "/sign-in");
    assert.doesNotMatch(textOf(ui.tree), /Sign out could not be completed/);
  } finally {
    ui.close();
  }
});

test("TV pairing is offered only after server-confirmed owner access and removed on account switch", async () => {
  const ui = await harness();
  try {
    ui.render();
    assert.ok(!links(ui.tree).includes("/activate"));
    assert.match(textOf(ui.tree), /Checking TV pairing access/);
    await ui.response(0, {
      accountType: "Platform owner",
      workspaces: [{ label: "Studio & operations", href: "/studio" }],
    });
    assert.ok(links(ui.tree).includes("/activate"));
    ui.setIdentity({ user: makeUser("user_instructor") });
    assert.ok(!links(ui.tree).includes("/activate"));
    await ui.response(1, instructor());
    assert.ok(!links(ui.tree).includes("/activate"));
    assert.match(textOf(ui.tree), /TV pairing is currently available to the platform owner/);
    ui.setIdentity({ user: makeUser("user_viewer") });
    await ui.response(2, viewer());
    assert.ok(!links(ui.tree).includes("/activate"));
    ui.setIdentity({ user: makeUser("user_unknown") });
    await ui.fail(3);
    assert.ok(!links(ui.tree).includes("/activate"));
    assert.match(textOf(ui.tree), /TV pairing access could not be checked/);
  } finally {
    ui.close();
  }
});

test("newsletter controls mount only for verified email and bind account, email and current session", async () => {
  const user = makeUser("user_newsletter");
  user.primaryEmailAddress.verification.status = "unverified";
  const ui = await harness({ user });
  try {
    ui.render();
    assert.equal(element(ui.tree, "newsletter-preferences"), undefined);
    const verified = makeUser("user_newsletter");
    ui.setIdentity({ user: verified, sessionId: "session-new" });
    const panel = element(ui.tree, "newsletter-preferences");
    assert.equal(panel.props.accountId, verified.id);
    assert.equal(panel.props.email, verified.primaryEmailAddress.emailAddress);
    assert.equal(panel.props.sessionId, "session-new");
    ui.setIdentity({ isSignedIn: false, user: null });
    assert.equal(element(ui.tree, "newsletter-preferences"), undefined);
  } finally {
    ui.close();
  }
});

test("returning to sign-in with an active browser session offers an explicit continuation and account switch", async () => {
  const ui = await harness();
  try {
    ui.setProps({ mode: "sign-in", returnTo: "/studio/brand-access" });
    for (let i = 0; i < 3; i++) {
      const tree = ui.render();
      assert.equal(element(tree, "sign-in"), undefined);
      assert.ok(links(tree).includes("/studio/brand-access"));
      assert.match(textOf(tree), /Switch account/);
    }
  } finally {
    ui.close();
  }
});
