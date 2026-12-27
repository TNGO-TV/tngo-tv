import test from "node:test";
import assert from "node:assert/strict";
import { invitationWebURL } from "../src/invite-url.ts";
const token = "a".repeat(43);
test("invitation links use only the fragment token and never accept roles or redirect targets", () => {
  const expected = `https://tngo.tv/invite#invite=${token}`;
  assert.equal(invitationWebURL(`https://tngo.tv/invite#invite=${token}`), expected);
  assert.equal(invitationWebURL(`tngo-preview://invite#invite=${token}`), expected);
  for (const value of [
    `https://evil.invalid/invite#invite=${token}`,
    `https://tngo.tv.evil.invalid/invite#invite=${token}`,
    `https://tngo.tv/invite?role=brand#invite=${token}`,
    `https://tngo.tv/invite#invite=${token}&role=brand`,
    `tngo-preview://invite?next=https://evil.invalid#invite=${token}`,
    `https://actor@tngo.tv/invite#invite=${token}`,
    `https://tngo.tv/invite#invite=short`,
    `http://tngo.tv/invite#invite=${token}`,
  ])
    assert.equal(invitationWebURL(value), null);
});
test("unknown ports fail closed", () => {
  assert.equal(invitationWebURL(`tngo-preview://invite:444#invite=${token}`), null);
  assert.equal(invitationWebURL(`https://tngo.tv:444/invite#invite=${token}`), null);
});

test("late initial invite URLs cannot reopen the prompt after background or overwrite a fresh foreground link", async () => {
  const { readFile } = await import("node:fs/promises"),
    { default: ts } = await import("typescript");
  const source = await readFile(new URL("../src/invite-links.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile(
    "invite-links.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "InviteLinks")
    .getFullText(ast);
  let state = null,
    mounted = false,
    cleanup,
    change,
    link,
    resolveInitial;
  const deps = {
    React: { Fragment: "fragment" },
    h: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Modal: "Modal",
    View: "View",
    Mark: "Mark",
    Copy: "Copy",
    Action: "Action",
    ThemeModeContext: { Provider: "ThemeModeProvider" },
    colors: { deep: "#000" },
    invitationWebURL,
    useState: () => [
      state,
      (value) => {
        state = value;
      },
    ],
    useEffect: (run) => {
      if (!mounted) {
        mounted = true;
        cleanup = run();
      }
    },
    AppState: {
      currentState: "active",
      addEventListener: (_event, callback) => {
        change = callback;
        return { remove() {} };
      },
    },
    Linking: {
      getInitialURL: () =>
        new Promise((resolve) => {
          resolveInitial = resolve;
        }),
      addEventListener: (_event, callback) => {
        link = callback;
        return { remove() {} };
      },
      openURL: async () => {},
    },
  };
  const key = crypto.randomUUID();
  globalThis[key] = deps;
  let InviteLinks;
  try {
    const code = ts.transpileModule(
      `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];${body}`,
      {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
          jsxFactory: "h",
        },
      },
    ).outputText;
    ({ InviteLinks } = await import(
      `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
    ));
  } finally {
    delete globalThis[key];
  }
  const all = (value) =>
    !value || typeof value !== "object"
      ? []
      : Array.isArray(value)
        ? value.flatMap(all)
        : [value, ...all(value.children)];
  const visible = () =>
    all(InviteLinks({ children: null })).find((node) => node.type === "Modal").props.visible;
  assert.equal(visible(), false);
  change("background");
  change("active");
  resolveInitial(`tngo-preview://invite#invite=${token}`);
  await new Promise(setImmediate);
  assert.equal(visible(), false);
  link({ url: `tngo-preview://invite#invite=${token}` });
  assert.equal(visible(), true);
  change("background");
  assert.equal(visible(), false);
  link({ url: `tngo-preview://invite#invite=${token}` });
  assert.equal(visible(), false);
  cleanup();
  change("active");
  link({ url: `tngo-preview://invite#invite=${token}` });
  assert.equal(visible(), false);
});
