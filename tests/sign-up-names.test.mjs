import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { load } from "./support/page-fixture.mjs";

/** A sign-up frame driven like a browser: state persists across renders. */
async function harness(submitContact) {
  const states = [],
    assigned = [];
  let cursor = 0;
  const deps = {
    React,
    ...(await load("lib/domain/account-scope.ts")),
    useRef(initial) {
      const index = cursor++;
      if (index === states.length) states.push({ current: initial });
      return states[index];
    },
    fetch: async (url, init) => {
      assert.equal(url, "/api/auth/login");
      const contact = JSON.parse(init.body);
      assert.equal(contact.phoneNumber, "+12025550123");
      assert.equal(contact.commsTermsAccepted, true);
      assert.equal(contact.commsTermsVersion, "2026-12-20");
      assert.equal("password" in contact, false);
      return submitContact(contact);
    },
    useState(initial) {
      const index = cursor++;
      if (index === states.length) states.push(initial);
      return [states[index], (value) => (states[index] = value)];
    },
    useUser: () => ({ isSignedIn: false }),
    sessionStorage: { setItem() {} },
    window: { location: { assign: (url) => assigned.push(url) } },
    FormData: URLSearchParams,
    layouts: {},
    safeAccountReturnTo: (value) => value || "/account",
  };
  const signUpFlow = await load("app/account/email-sign-up.ts", deps);
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", { ...deps, ...signUpFlow });
  const frame = SignUpFrame({ returnTo: "/account", enabled: true });
  const render = () => {
    cursor = 0;
    return frame.type(frame.props).props;
  };
  const submit = (fields) => render().submit({ preventDefault() {}, currentTarget: fields });
  return { render, submit, assigned };
}
const account = {
  email: "member@example.test",
  password: "fixture",
  confirm: "fixture",
  phoneNumber: "+12025550123",
  terms: "on",
};

test("sign up asks for a first and a last name and sends both", async () => {
  const created = [];
  const flow = await harness(async (details) => {
    created.push(details);
    return Response.json({ url: "https://issuer.fixture.invalid/authorize" });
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
      phoneNumber: "+12025550123",
      commsTermsAccepted: true,
      commsTermsVersion: "2026-12-20",
      mode: "sign-up",
      returnTo: "/account",
    },
  ]);
  assert.deepEqual(flow.assigned, ["https://issuer.fixture.invalid/authorize"]);
});

test("incomplete issuer setup never claims verification or completion and retry retains required names", async () => {
  let available = false;
  const attempts = [];
  const flow = await harness(async (details) => {
    attempts.push(details);
    return available
      ? Response.json({ url: "https://issuer.fixture.invalid/authorize" })
      : Response.json({ error: "ACCOUNT_DETAILS_INCOMPLETE" }, { status: 400 });
  });
  const input = { firstName: "Ada", lastName: "Fixture", ...account };
  await flow.submit(input);
  assert.match(flow.render().error, /Account setup could not start/);
  assert.doesNotMatch(flow.render().error, /incorrect code|verified|complete account/i);
  assert.deepEqual(flow.assigned, []);
  available = true;
  await flow.submit(input);
  assert.equal(flow.render().error, "");
  assert.deepEqual(attempts[1], attempts[0]);
  assert.deepEqual(flow.assigned, ["https://issuer.fixture.invalid/authorize"]);
});
