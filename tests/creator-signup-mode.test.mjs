import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import * as domain from "../lib/domain/creator-signup.ts";

async function load(file, deps = {}) {
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__creator_signup_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
const apiError = (code, message, status = 400) =>
  Response.json({ error: code, message }, { status });
const server = await load("lib/server/creator-onboarding.ts", { ...domain, apiError });

const valid = {
  channelName: "Field Notes",
  handle: "",
  about: "Long-range films from the high desert.",
  website: "https://example.test",
  country: "South Africa",
  consentConfirmed: true,
};
function request(body, headers = {}) {
  return new Request("https://tngo.tv/api/v1/creator-onboarding", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "creator-0123456789abcdef",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
function deps(overrides = {}) {
  const calls = [];
  return {
    calls,
    value: {
      mode: "apply",
      account: { email: "maker@example.test", accountUserId: "clerk:user_1" },
      available: async () => true,
      submitEnquiry: async (forward) => {
        calls.push({ headers: Object.fromEntries(forward.headers), body: await forward.json() });
        return Response.json(
          { accepted: true, reference: "TNGO-261019-ABCDEF12" },
          { status: 201 },
        );
      },
      ...overrides,
    },
  };
}

test("CREATOR_SIGNUP_MODE defaults to apply and only an exact self-serve value switches", () => {
  for (const value of [undefined, "", "apply", "Self", "selfserve", 1, null])
    assert.equal(domain.creatorSignupMode(value), "apply");
  for (const value of ["self-serve", " SELF-SERVE "])
    assert.equal(domain.creatorSignupMode(value), "self-serve");
  assert.equal(domain.creatorOnboardingStep("about"), "about");
  assert.equal(domain.creatorOnboardingStep("../admin"), "channel");
});

test("onboarding normalizes handles and validates each step", () => {
  const value = domain.normalizeCreatorOnboarding({
    channelName: "  Field   Notes ",
    handle: "@@Field Notes!",
  });
  assert.equal(value.channelName, "Field Notes");
  assert.equal(value.handle, "field-notes");
  assert.deepEqual(Object.keys(domain.validateCreatorOnboarding(value, "channel")), []);
  assert.ok(domain.validateCreatorOnboarding({ ...value, handle: "example" }, "channel").handle);
  assert.ok(domain.validateCreatorOnboarding({ ...value, about: "short" }, "about").about);
  assert.ok(
    domain.validateCreatorOnboarding(
      { ...value, about: "Long enough intro", website: "javascript:alert(1)" },
      "about",
    ).website,
  );
});

test("apply mode records a private Creator enquiry for review and never provisions or publishes", async () => {
  const d = deps({
    provisioner: async () => {
      throw new Error("must not provision in apply mode");
    },
  });
  const response = await server.submitCreatorOnboarding(request(valid), d.value);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.mode, "apply");
  assert.equal(body.reference, "TNGO-261019-ABCDEF12");
  assert.equal(body.studioPath, null);
  assert.equal(body.handle, "field-notes");
  assert.equal(d.calls.length, 1);
  const sent = d.calls[0].body;
  assert.equal(sent.intent, "creator");
  assert.equal(sent.replyEmail, "maker@example.test");
  assert.equal(sent.consentConfirmed, true);
  assert.equal(sent.subject, "Creator application: Field Notes (@field-notes)");
  assert.match(sent.message, /Sign-up mode: apply/);
  assert.match(sent.message, /Website: https:\/\/example\.test/);
  assert.equal(sent.website, undefined, "the enquiry honeypot field is never filled");
  assert.equal(d.calls[0].headers["idempotency-key"], "creator-0123456789abcdef");
});

test("self-serve mode uses the provisioning hook only when one is connected", async () => {
  const none = deps({ mode: "self-serve", provisioner: server.getSelfServeCreatorProvisioner() });
  const unwired = await (await server.submitCreatorOnboarding(request(valid), none.value)).json();
  assert.equal(unwired.mode, "self-serve");
  assert.equal(unwired.studioPath, null);
  assert.match(none.calls[0].body.subject, /^Creator sign-up: /);
  const seen = [];
  const wired = deps({
    mode: "self-serve",
    provisioner: async (input) => {
      seen.push(input);
      return { provisioned: true, studioPath: "/channel-studio" };
    },
  });
  const body = await (await server.submitCreatorOnboarding(request(valid), wired.value)).json();
  assert.equal(body.studioPath, "/channel-studio");
  assert.equal(seen[0].handle, "field-notes");
  assert.equal(seen[0].reference, "TNGO-261019-ABCDEF12");
  assert.equal(server.getCreatorPlanHook(), null, "no payment step until a tariff is chosen");
});

test("onboarding requires sign-in, consent, a submission key, known fields and open intake", async () => {
  assert.equal(
    (
      await server.submitCreatorOnboarding(
        request(valid),
        deps({ account: { email: "", accountUserId: "" } }).value,
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await server.submitCreatorOnboarding(
        request({ ...valid, consentConfirmed: false }),
        deps().value,
      )
    ).status,
    400,
  );
  assert.equal(
    (await server.submitCreatorOnboarding(request(valid, { "idempotency-key": "x" }), deps().value))
      .status,
    400,
  );
  assert.equal(
    (await server.submitCreatorOnboarding(request({ ...valid, role: "owner" }), deps().value))
      .status,
    400,
  );
  const invalid = await server.submitCreatorOnboarding(
    request({ ...valid, channelName: "x", handle: "" }),
    deps().value,
  );
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).fields.channelName);
  const closed = deps({ available: async () => false });
  assert.equal((await server.submitCreatorOnboarding(request(valid), closed.value)).status, 503);
  assert.equal(closed.calls.length, 0);
  const failing = deps({
    submitEnquiry: async () => Response.json({ error: "ENQUIRY_RATE_LIMIT" }, { status: 429 }),
  });
  assert.equal((await server.submitCreatorOnboarding(request(valid), failing.value)).status, 429);
});

test("Become a creator leads to the Clerk sign-up form only, then onboarding", async () => {
  const [home, bindings, signUp, customer] = await Promise.all(
    [
      "app/creators/page.tsx",
      "app/creators/creators-exact-bindings.ts",
      "app/creators/sign-up/page.tsx",
      "lib/auth/customer.ts",
    ].map((file) => readFile(file, "utf8")),
  );
  // Creator home frame 191:159: every "Become a creator" button opens the sign-up path.
  assert.match(home, /creatorHomeBindings\(frames,CREATOR_SIGN_UP_PATH,/);
  assert.match(
    bindings,
    /if \(tree\.textIn\(button\)\?\.text === "Become a creator"\) set\(button, \{ href: signUpPath \}\)/,
  );
  assert.match(signUp, /<AccountPanel mode="sign-up" returnTo=\{CREATOR_ONBOARDING_PATH\} \/>/);
  assert.doesNotMatch(signUp, /AccountScreen|Your TNGO starts here|Explore the Academy/);
  assert.match(customer, /"\/creators\/onboarding"/);
  await assert.rejects(readFile("app/creators/example/page.tsx", "utf8"), { code: "ENOENT" });
});

test("onboarding keeps only fields, short labels and short buttons", async () => {
  const [client, page] = await Promise.all(
    ["app/creators/onboarding/creator-onboarding.tsx", "app/creators/onboarding/page.tsx"].map(
      (file) => readFile(file, "utf8"),
    ),
  );
  assert.doesNotMatch(
    client + page,
    /Application sent|Channel created|Your channel|About you|Could not save|Confirm to continue|creatorReference|resolveTngoEnquiryRoute|\{consent\}/,
  );
  assert.match(client, /<span>I agree<\/span>/);
  for (const message of Object.values(
    domain.validateCreatorOnboarding({
      channelName: "",
      handle: "",
      about: "",
      website: "nope",
      country: "",
    }),
  ))
    assert.ok(message.split(" ").length <= 2, message);
});
