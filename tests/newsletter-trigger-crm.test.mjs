import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
import { calls as logCalls } from "./support/log-stub.mjs";

const INTAKE_AUTH_VALUE = ["tngo", "intake", "fixture", "value"].join("-");
const USER_EMAIL = "Member.Private@Example.com";

test("cleanly no-ops when TANK_URL or token env vars are unset or email is empty", async () => {
  logCalls.length = 0;
  const intake = await load("lib/server/trigger-crm-intake.ts", { env: {} });

  let fetchCalls = 0;
  const fetcher = async () => {
    fetchCalls += 1;
    return new Response("{}", { status: 200 });
  };

  assert.equal(intake.triggerNewsletterIntakeSettings({}), null);
  assert.equal(
    intake.triggerNewsletterIntakeSettings({ TANK_URL: "https://tank.tervory.com" }),
    null,
  );
  assert.equal(
    intake.triggerNewsletterIntakeSettings({ TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE }),
    null,
  );
  assert.equal(
    intake.triggerNewsletterIntakeSettings({
      TANK_URL: "http://insecure.example.com",
      TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
    }),
    null,
  );

  const unconfigured = await intake.forwardNewsletterToTriggerCrm(
    { email: USER_EMAIL, name: "Alex Shooter", ref: "tngo-tv" },
    { env: {}, fetcher },
  );
  assert.deepEqual(unconfigured, { forwarded: false, reason: "unconfigured" });

  const missingEmail = await intake.forwardNewsletterToTriggerCrm(
    { email: "", name: "Opaque Member", ref: "tngo-tv" },
    {
      env: {
        TANK_URL: "https://tank.tervory.com",
        TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
      },
      fetcher,
    },
  );
  assert.deepEqual(missingEmail, { forwarded: false, reason: "invalid_email" });
  assert.equal(fetchCalls, 0);
  assert.equal(logCalls.length, 0);
});

test("forwards validated newsletter signup to Tank Trigger CRM intake with strict Submission payload", async () => {
  logCalls.length = 0;
  const intake = await load("lib/server/trigger-crm-intake.ts", { env: {} });

  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify({ subscribed: true, kind: "newsletter", slug: "tngo-news" }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const result = await intake.forwardNewsletterToTriggerCrm(
    { email: USER_EMAIL, name: "Alex Van Der Merwe", ref: "tngo-tv" },
    {
      env: {
        TANK_URL: "https://tank.tervory.com/",
        TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
      },
      fetcher,
    },
  );

  assert.deepEqual(result, { forwarded: true, status: 200 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://tank.tervory.com/v1/trigger/crm/intake/tngo-newsletter");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.authorization, `Bearer ${INTAKE_AUTH_VALUE}`);
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    email: "member.private@example.com",
    first_name: "Alex",
    last_name: "Van Der Merwe",
    ref: "tngo-tv",
  });
  assert.equal(logCalls.length, 0);
});

test("supports custom TRIGGER_CRM_INTAKE_FORM_ID override", async () => {
  logCalls.length = 0;
  const intake = await load("lib/server/trigger-crm-intake.ts", { env: {} });
  let seenUrl = "";
  const result = await intake.forwardNewsletterToTriggerCrm(
    { email: USER_EMAIL, name: "Solo", ref: "tngo-tv" },
    {
      env: {
        TANK_URL: "https://tank.tervory.com",
        TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
        TRIGGER_CRM_INTAKE_FORM_ID: "tngo-dispatch",
      },
      fetcher: async (url) => {
        seenUrl = String(url);
        return new Response(JSON.stringify({ subscribed: true, kind: "newsletter" }), {
          status: 200,
        });
      },
    },
  );
  assert.deepEqual(result, { forwarded: true, status: 200 });
  assert.equal(seenUrl, "https://tank.tervory.com/v1/trigger/crm/intake/tngo-dispatch");
});

test("fails open on 5xx and timeout without logging email, name, or bearer token", async () => {
  logCalls.length = 0;
  const intake = await load("lib/server/trigger-crm-intake.ts", { env: {} });
  const env = {
    TANK_URL: "https://tank.tervory.com",
    TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
  };

  const r503 = await intake.forwardNewsletterToTriggerCrm(
    { email: USER_EMAIL, name: "Secret Member", ref: "tngo-tv" },
    {
      env,
      fetcher: async () =>
        new Response(`failed for ${USER_EMAIL} ${INTAKE_AUTH_VALUE}`, { status: 503 }),
    },
  );
  assert.deepEqual(r503, { forwarded: false, status: 503, reason: "upstream_error" });

  const rTimeout = await intake.forwardNewsletterToTriggerCrm(
    { email: USER_EMAIL, name: "Timeout Member", ref: "tngo-tv" },
    {
      env,
      timeoutMs: 25,
      fetcher: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error(`aborted ${USER_EMAIL} ${INTAKE_AUTH_VALUE}`);
            err.name = "AbortError";
            reject(err);
          });
        }),
    },
  );
  assert.deepEqual(rTimeout, { forwarded: false, reason: "timeout" });

  assert.equal(logCalls.length, 2);
  assert.equal(logCalls[0].method, "logEvent");
  assert.equal(logCalls[0].scope, "public.newsletter.trigger_crm");
  assert.equal(logCalls[0].context.status, 503);
  assert.equal(logCalls[1].method, "logEvent");
  assert.equal(logCalls[1].scope, "public.newsletter.trigger_crm");
  assert.equal(logCalls[1].context.status, 503);
  const serialized = JSON.stringify(logCalls).toLowerCase();
  assert.equal(serialized.includes("member.private@example.com"), false);
  assert.equal(serialized.includes("secret member"), false);
  assert.equal(serialized.includes("timeout member"), false);
  assert.equal(serialized.includes(INTAKE_AUTH_VALUE.toLowerCase()), false);
});

test("POST /api/v1/newsletter-preferences forwards only new subscriptions and stays 201 on CRM failure", async () => {
  logCalls.length = 0;
  const intake = await load("lib/server/trigger-crm-intake.ts", {
    env: {
      TANK_URL: "https://tank.tervory.com",
      TRIGGER_CRM_INTAKE_KEY_TNGO_NL: INTAKE_AUTH_VALUE,
    },
  });

  const forwarded = [];
  let saveResult = {
    preferenceId: "newsletter_abc",
    externalId: "tngo_newsletter_abc",
    status: "subscribed",
    version: 1,
    replayed: false,
  };

  const route = await load("app/api/v1/newsletter-preferences/route.ts", {
    getNewsletterPreference: async () => ({}),
    saveNewsletterPreference: async () => saveResult,
    NewsletterPreferenceError: class extends Error {},
    forwardNewsletterToTriggerCrm: async (input, options) => {
      forwarded.push(input);
      return await intake.forwardNewsletterToTriggerCrm(input, {
        ...options,
        fetcher: async () => new Response("upstream down", { status: 502 }),
      });
    },
    getCustomerContext: () => ({
      user: {
        accountUserId: "trigger:user_123",
        email: USER_EMAIL,
        displayName: "Alex",
        fullName: "Alex Shooter",
        provider: "trigger",
      },
    }),
    JsonBodyError: class extends Error {},
    readJsonBody: async () => ({ subscribed: true, consentConfirmed: true }),
    apiError: (code, message, status) => Response.json({ error: { code, message } }, { status }),
    requireSameOrigin: () => null,
  });

  const makePost = () =>
    new Request("https://tngo.tv/api/v1/newsletter-preferences", {
      method: "POST",
      headers: {
        origin: "https://tngo.tv",
        "content-type": "application/json",
        "idempotency-key": ["newsletter", "fixture", "idempotency", "0001"].join("-"),
      },
      body: JSON.stringify({ subscribed: true, consentConfirmed: true }),
    });

  // New subscription: forwards to Trigger CRM and still returns 201 even when Tank returns 502.
  const first = await route.POST(makePost());
  assert.equal(first.status, 201);
  assert.equal(forwarded.length, 1);
  assert.deepEqual(forwarded[0], {
    email: USER_EMAIL,
    name: "Alex Shooter",
    ref: "tngo-tv",
  });

  // Replayed subscription: does not re-forward.
  saveResult = { ...saveResult, replayed: true };
  const replay = await route.POST(makePost());
  assert.equal(replay.status, 200);
  assert.equal(forwarded.length, 1);

  // Unsubscribe: does not forward.
  saveResult = { ...saveResult, status: "unsubscribed", version: 2, replayed: false };
  const unsub = await route.POST(makePost());
  assert.equal(unsub.status, 201);
  assert.equal(forwarded.length, 1);
});
