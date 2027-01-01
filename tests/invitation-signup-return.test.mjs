import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { isolatedTriggerBoundary } from "./support/trigger-identity-fixture.mjs";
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
  const assigned = t.mock.fn();
  const identity = await isolatedTriggerBoundary({ subjects: ["user_invitee"] });
  identity.env.TNGO_VAULT_URL = "https://vault.fixture.invalid";
  identity.env.TNGO_VAULT_INGEST_TOKEN = "isolated-vault-fixture";
  const vaults = [];
  const provider = async (input, init) => {
    if (String(input).startsWith(identity.env.TNGO_VAULT_URL)) {
      vaults.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    return identity.issuer.fetch(input, init);
  };
  let flowCookie;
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
      assert.equal(url, "/api/auth/login");
      created.push(JSON.parse(init.body));
      const response = await identity.auth.handleTriggerAuth(
        new Request(new URL(url, origin), { ...init, headers: { ...init.headers, origin } }),
        identity.env,
        provider,
      );
      flowCookie = response.headers.getSetCookie()[0].split(";")[0];
      return response;
    },
    safeAccountReturnTo,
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
  const { pinnedSignUpPolicies } = await loadD1Module("app/legal/pinned-policies.ts");
  const { terms, privacy } = pinnedSignUpPolicies();
  const policyAcceptance = {
    terms: { version: terms.version, sha256: terms.sha256 },
    privacy: { version: privacy.version, sha256: privacy.sha256 },
  };
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", {
    ...hookDeps,
    pinnedSignUpPolicies,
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
    customerConfiguration: () => ({ enabled: true }),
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
      phoneNumber: "+12025550123",
      terms: "on",
    },
  });
  assert.deepEqual(created, [
    {
      mode: "sign-up",
      returnTo: "/invite/accept",
      phoneNumber: "+12025550123",
      commsTermsAccepted: true,
      commsTermsVersion: "2026-12-20",
      policyAcceptance,
    },
  ]);
  assert.equal(assigned.mock.calls.length, 1);
  const authUrl = assigned.mock.calls[0].arguments[0];
  assert.equal(new URL(authUrl).origin, identity.issuer.issuer);
  assert.doesNotMatch(authUrl, /tngo\.test|12025550123/);
  const callback = identity.issuer.authorize(authUrl, "user_invitee");
  const complete = await identity.auth.handleTriggerAuth(
    new Request(callback, { headers: { cookie: flowCookie } }),
    identity.env,
    provider,
  );
  assert.equal(complete.status, 303, await complete.clone().text());
  assert.equal(complete.headers.get("location"), "/invite/accept");
  assert.equal(vaults.length, 1);
  assert.equal(vaults[0].accountUserId, "trigger:user_invitee");
  assert.equal(vaults[0].email, "user_invitee@tngo.test");
  assert.equal(vaults[0].phoneNumber, "+12025550123");
  assert.equal(vaults[0].termsAccepted, true);
  assert.deepEqual(vaults[0].policyAcceptance, policyAcceptance);
});
