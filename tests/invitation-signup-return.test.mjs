import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("a signed-out invite survives sign-up and email verification and returns to its acceptance page", async (t) => {
  const fixture = await studiosFixture();
  t.after(fixture.close);
  const crypto = await load("lib/server/crypto.ts");
  const brand = await load("lib/server/brand-studio.ts");
  const invitation = await load("lib/server/invitations.ts", {
    ...crypto,
    ...brand,
    ...(await load("lib/domain/invitations.ts")),
  });
  const api = await load("app/api/invitations/route.ts", {
    ...crypto,
    ...brand,
    ...invitation,
    ...(await load("lib/server/request.ts")),
    getCustomerContext: () => ({ user: null }),
    getD1: () => fixture.db,
  });
  const token = "v".repeat(43);
  insert(fixture.raw, "invitations", {
    id: "signup-invite",
    email: "invitee@example.test",
    role: "viewer",
    token_hash: await crypto.sha256Hex(token),
    status: "invited",
    expires_at: "2099-01-01",
  });
  const origin = "https://tngo.tv";
  const navigation = Promise.withResolvers();
  const { InviteClient } = await load("app/invite/invite-client.tsx", {
    React,
    AccessCard: () => null,
    useState: () => ["", navigation.reject],
    useEffect: (run) => run(),
    window: {
      location: { hash: "#invite=" + token, replace: navigation.resolve },
      history: { replaceState() {} },
    },
    fetch: (path, init) =>
      api.POST(
        new Request(new URL(path, origin), { ...init, headers: { ...init.headers, origin } }),
      ),
  });
  InviteClient();
  const signupUrl = new URL(await navigation.promise, origin);
  assert.equal(signupUrl.pathname, "/sign-up");
  assert.equal(signupUrl.searchParams.get("return_to"), "/invite/accept");
  const { safeAccountReturnTo } = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
  const activated = t.mock.fn(),
    assigned = t.mock.fn(),
    prepare = t.mock.fn();
  const states = [],
    created = [];
  let cursor = 0;
  const hookDeps = {
    React,
    ...(await load("lib/domain/account-scope.ts")),
    useRef(initial) {
      const index = cursor++;
      if (index === states.length) states.push({ current: initial });
      return states[index];
    },
    fetch: async (url, init) => {
      assert.equal(url, "/api/account/vault-contact");
      assert.deepEqual(JSON.parse(init.body), {
        email: "invitee@example.test",
        phoneNumber: "+12025550123",
        commsTermsAccepted: true,
        commsTermsVersion: "2026-12-20",
        source: "web",
      });
      return Response.json({ vaulted: true, termsVersion: "2026-12-20" });
    },
    layouts: {},
    safeAccountReturnTo,
    useSignUp: () => ({
      isLoaded: true,
      signUp: {
        create: async (details) => created.push(details),
        prepareEmailAddressVerification: prepare,
        attemptEmailAddressVerification: async () => ({
          status: "complete",
          createdSessionId: "session_fixture",
          createdUserId: "user_fixture",
        }),
      },
    }),
    useClerk: () => ({ setActive: activated }),
    useUser: () => ({ isSignedIn: false }),
    useState(initial) {
      const index = cursor++;
      if (index === states.length) states.push(initial);
      return [
        states[index],
        (value) => {
          states[index] = value;
        },
      ];
    },
    sessionStorage: { setItem() {} },
    window: { location: { assign: assigned } },
    FormData: URLSearchParams,
  };
  const signUpFlow = await load("app/account/email-sign-up.ts", hookDeps);
  // eslint-disable-next-line no-unused-vars
  const Link = ({ prefetch, ...props }) => React.createElement("a", props);
  const accessKit = await load("app/access-kit/access-shell.tsx", { React, Link });
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", {
    ...hookDeps,
    ...accessKit,
    Link,
    ...signUpFlow,
  });
  const { AccountScreen } = await load("app/account/account-screen.tsx", {
    React,
    SignUpFrame,
    ...accessKit,
    safeAccountReturnTo,
    env: {},
    clerkConfiguration: () => ({ enabled: true }),
  });
  const { default: SignUpPage } = await load("app/sign-up/page.tsx", {
    React,
    AccountScreen,
    PAYWALL_ENFORCED: false,
  });
  const page = await SignUpPage({
    searchParams: Promise.resolve(Object.fromEntries(signupUrl.searchParams)),
  });
  // The sign-up screen is TNGO's access shell holding the sign-up form.
  const shell = page.type(page.props);
  assert.equal(shell.type, accessKit.AccessShell);
  const screen = shell.props.children;
  const frame = screen.type(screen.props);
  function render() {
    cursor = 0;
    return frame.type(frame.props).props;
  }
  await render().submit({
    preventDefault() {},
    currentTarget: {
      firstName: "Ada",
      lastName: "Fixture",
      email: "invitee@example.test",
      phoneNumber: "+12025550123",
      terms: "on",
      password: "fixture",
      confirm: "fixture",
    },
  });
  assert.deepEqual(created, [
    {
      firstName: "Ada",
      lastName: "Fixture",
      emailAddress: "invitee@example.test",
      password: "fixture",
      legalAccepted: true,
    },
  ]);
  assert.equal(prepare.mock.callCount(), 1);
  assert.equal(render().verify, true);
  await render().submit({ preventDefault() {}, currentTarget: { code: "123456" } });
  assert.deepEqual(
    activated.mock.calls.map((call) => call.arguments),
    [[{ session: "session_fixture" }]],
  );
  assert.deepEqual(
    assigned.mock.calls.map((call) => call.arguments),
    [["/invite/accept"]],
  );
});
