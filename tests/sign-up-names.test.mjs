import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { load } from "./support/figma-layout-fixture.mjs";

/** A sign-up frame driven like a browser: state persists across renders. */
async function harness(signUp) {
  const states = [];
  let cursor = 0;
  const deps = {
    React,
    useState(initial) {
      const index = cursor++;
      if (index === states.length) states.push(initial);
      return [states[index], (value) => (states[index] = value)];
    },
    useSignUp: () => ({ isLoaded: true, signUp }),
    useClerk: () => ({ setActive: async () => {} }),
    useUser: () => ({ isSignedIn: false }),
    sessionStorage: { setItem() {} },
    window: { location: { assign() {} } },
    FormData: URLSearchParams,
    layouts: {},
    safeAccountReturnTo: (value) => value || "/account",
  };
  const { useEmailSignUp } = await load("app/account/email-sign-up.ts", deps);
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", { ...deps, useEmailSignUp });
  const frame = SignUpFrame({ returnTo: "/account", enabled: true });
  const render = () => {
    cursor = 0;
    return frame.type(frame.props).props;
  };
  const submit = (fields) => render().submit({ preventDefault() {}, currentTarget: fields });
  return { render, submit };
}
const account = { email: "member@example.test", password: "fixture", confirm: "fixture" };

test("sign up asks for a first and a last name and sends both", async () => {
  const created = [];
  const flow = await harness({
    create: async (details) => created.push(details),
    prepareEmailAddressVerification: async () => {},
  });
  for (const names of [
    {},
    { firstName: "Ada" },
    { lastName: "Fixture" },
    { firstName: " ", lastName: "Fixture" },
  ]) {
    await flow.submit({ ...names, ...account });
    assert.equal(flow.render().error, "Enter your first and last name.");
  }
  assert.equal(created.length, 0, "nothing reaches the account provider without both names");
  await flow.submit({ firstName: " Ada ", lastName: "Fixture", ...account });
  assert.deepEqual(created, [
    {
      firstName: "Ada",
      lastName: "Fixture",
      emailAddress: "member@example.test",
      password: "fixture",
      legalAccepted: true,
    },
  ]);
  assert.equal(flow.render().verify, true);
});

test("a right code with details still missing says so, not that the code is wrong", async () => {
  let status = "missing_requirements";
  const flow = await harness({
    create: async () => {},
    prepareEmailAddressVerification: async () => {},
    attemptEmailAddressVerification: async ({ code }) => {
      if (code !== "123456") throw new Error("incorrect code");
      return { status, createdSessionId: status === "complete" ? "session_fixture" : null };
    },
  });
  await flow.submit({ firstName: "Ada", lastName: "Fixture", ...account });
  await flow.submit({ code: "000000" });
  assert.equal(flow.render().error, "Check your verification code.");
  await flow.submit({ code: "123456" });
  assert.equal(flow.render().error, "Complete your account details.");
  status = "complete";
  await flow.submit({ code: "123456" });
  assert.equal(flow.render().error, "");
});
