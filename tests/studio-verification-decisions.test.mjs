import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import ts from "typescript";

const file = "app/studio/community-verification/verification-desk.tsx";
const source = await readFile(new URL("../" + file, import.meta.url), "utf8");
const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
const card = ast.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === "ReviewCard",
);
const { outputText } = ts.transpileModule(card.getText(ast), {
  fileName: file,
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
  },
});

function harness(status) {
  const hooks = [],
    requests = [];
  let cursor = 0;
  const useState = (initial) => {
    const i = cursor++;
    if (!(i in hooks)) hooks[i] = initial;
    return [
      hooks[i],
      (value) => {
        hooks[i] = value;
      },
    ];
  };
  class Button {
    constructor(value) {
      this.value = value;
    }
  }
  const fetch = async (url, init) => {
    assert.equal(url, "/api/studio/community-verification");
    assert.equal(init.method, "PATCH");
    requests.push(JSON.parse(init.body));
    return Response.json({ saved: true });
  };
  const component = new Function(
    "React",
    "useState",
    "fetch",
    "HTMLButtonElement",
    outputText + "\nreturn ReviewCard;",
  )(React, useState, fetch, Button);
  function walk(element) {
    if (!React.isValidElement(element)) return [];
    return [element, ...React.Children.toArray(element.props.children).flatMap(walk)];
  }
  const elements = () => {
    cursor = 0;
    return walk(
      component({
        item: { accountUserId: "account", displayName: "Member", status, version: 3 },
        refresh() {},
      }),
    );
  };
  const find = (fn) => {
    const result = elements().find(fn);
    assert.ok(result);
    return result;
  };
  return {
    requests,
    find,
    submit: async (useControl) => {
      const button = find((e) => e.type === "button" && e.props.type === "submit");
      assert.equal(button.props.disabled, false);
      await find((e) => e.type === "form").props.onSubmit({
        preventDefault() {},
        nativeEvent: { submitter: useControl ? new Button(button.props.value) : null },
      });
    },
  };
}

test("approval explicitly attests the existing check on the second decision click", async () => {
  const h = harness("pending");
  h.find((e) => e.type === "button" && e.props.children === "Approve").props.onClick();
  h.find((e) => e.type === "input" && e.props.pattern).props.onChange({
    target: { value: "case_0001" },
  });
  h.find((e) => e.type === "input" && e.props.type === "datetime-local").props.onChange({
    target: { value: "2027-01-01T12:00" },
  });
  assert.deepEqual(h.requests, []);
  await h.submit(false);
  assert.deepEqual(h.requests, [], "a submit without the attestation control must not approve");
  await h.submit(true);
  assert.deepEqual(h.requests, [
    {
      accountUserId: "account",
      version: 3,
      decision: "approved",
      method: "assisted_identity_review",
      evidenceReference: "case_0001",
      expiresAt: new Date("2027-01-01T12:00").toISOString(),
      confirmedCheck: true,
    },
  ]);
});

test("declining and revoking send one confirmed decision without an evidence field", async () => {
  for (const [status, label, decision] of [
    ["pending", "Decline", "rejected"],
    ["approved", "Revoke verification", "revoked"],
  ]) {
    const h = harness(status);
    h.find((e) => e.type === "button" && e.props.children === label).props.onClick();
    assert.deepEqual(h.requests, []);
    await h.submit(true);
    assert.deepEqual(h.requests, [{ accountUserId: "account", version: 3, decision }]);
  }
});
