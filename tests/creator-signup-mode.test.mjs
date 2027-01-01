import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import * as domain from "../lib/domain/creator-signup.ts";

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




test("Become a creator leads to the Trigger sign-up form only, then onboarding", async () => {
  const [home, signUp, customer] = await Promise.all(
    ["app/creators/page.tsx", "app/creators/sign-up/page.tsx", "lib/auth/customer.ts"].map((file) =>
      readFile(file, "utf8"),
    ),
  );
  assert.match(home, /href=\{CREATOR_SIGN_UP_PATH\}/);
  assert.match(home, /Become a creator/);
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
