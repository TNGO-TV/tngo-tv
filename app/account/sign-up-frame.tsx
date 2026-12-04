"use client";
import type { FormEvent } from "react";
import { useUser } from "@clerk/react";
import { useEmailSignUp } from "./email-sign-up";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import layouts from "../figma-layouts/data/sign-up.json";

const frames = layouts as unknown as RouteLayouts;
const FORM_ID = "tngo-sign-up";

/** /sign-up (frames 193:411 family, with the First name and Last name fields of the 30 Nov
 * owner-approval frames 462:9005 family). The account provider owns passwords and email
 * verification; the frame's fields are its form. Every account has a first and a last name. After Create account, Email address takes
 * the emailed code and Create account becomes Verify email. */
export function SignUpFrame({ returnTo, enabled }: { returnTo: string; enabled: boolean }) {
  // The account provider's hooks exist only when account access is configured.
  return enabled ? (
    <LiveSignUpFrame returnTo={returnTo} />
  ) : (
    <SignUpFrameView returnTo={returnTo} enabled={false} />
  );
}

function LiveSignUpFrame({ returnTo }: { returnTo: string }) {
  const flow = useEmailSignUp(),
    { isSignedIn } = useUser();
  const destination = safeAccountReturnTo(returnTo);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (flow.verify) {
      if (await flow.confirm(String(fields.get("code") ?? ""))) {
        sessionStorage.setItem("tngo_signup_completed", "1");
        window.location.assign(destination);
      }
      return;
    }
    const password = String(fields.get("password") ?? "");
    if (password !== fields.get("confirm")) return flow.reject("Passwords must match.");
    const firstName = String(fields.get("firstName") ?? "").trim(),
      lastName = String(fields.get("lastName") ?? "").trim();
    if (!firstName || !lastName) return flow.reject("Enter your first and last name.");
    await flow.start({
      firstName,
      lastName,
      emailAddress: String(fields.get("email") ?? ""),
      password,
      legalAccepted: true,
    });
  }
  return (
    <SignUpFrameView
      returnTo={returnTo}
      enabled
      isLoaded={flow.isLoaded}
      isSignedIn={Boolean(isSignedIn)}
      busy={flow.busy}
      verify={flow.verify}
      error={flow.error}
      submit={submit}
    />
  );
}

type ViewProps = {
  returnTo: string;
  enabled: boolean;
  isLoaded?: boolean;
  isSignedIn?: boolean;
  busy?: boolean;
  verify?: boolean;
  error?: string;
  submit?: (event: FormEvent<HTMLFormElement>) => void;
};
function SignUpFrameView({
  returnTo,
  enabled,
  isLoaded = false,
  isSignedIn = false,
  busy = false,
  verify = false,
  error = "",
  submit = (event) => event.preventDefault(),
}: ViewProps) {
  const destination = safeAccountReturnTo(returnTo);
  const signIn = `/sign-in?return_to=${encodeURIComponent(destination)}`;
  const bindings = bindDevices(frames, (tree, set) => {
    const group = (name: string) =>
      tree
        .descendants(tree.root)
        .find((node: LayoutNode) => node.text === null && node.name === name);
    const input = (name: string) => {
      const container = group(name);
      return container ? tree.find(container, "Input")[0] : undefined;
    };
    const label = (name: string) => {
      const container = group(name);
      return container ? tree.children(container).find((node) => node.text !== null) : undefined;
    };
    if (verify) {
      set(label("Email address"), { text: "Verification code" });
      set(input("Email address"), {
        input: {
          form: FORM_ID,
          name: "code",
          label: "Verification code",
          autoComplete: "one-time-code",
          required: true,
        },
      });
      for (const name of [
        "First name",
        "Last name",
        "Password",
        "Confirm password",
        "I agree to the Terms and Privacy Policy.",
      ])
        set(group(name), { covered: true });
    } else {
      set(input("First name"), {
        input: {
          form: FORM_ID,
          name: "firstName",
          label: "First name",
          autoComplete: "given-name",
          required: true,
        },
      });
      set(input("Last name"), {
        input: {
          form: FORM_ID,
          name: "lastName",
          label: "Last name",
          autoComplete: "family-name",
          required: true,
        },
      });
      set(input("Email address"), {
        input: {
          form: FORM_ID,
          name: "email",
          type: "email",
          label: "Email address",
          autoComplete: "email",
          required: true,
        },
      });
      set(input("Password"), {
        input: {
          form: FORM_ID,
          name: "password",
          type: "password",
          label: "Password",
          autoComplete: "new-password",
          required: true,
        },
      });
      set(input("Confirm password"), {
        input: {
          form: FORM_ID,
          name: "confirm",
          type: "password",
          label: "Confirm password",
          autoComplete: "new-password",
          required: true,
        },
      });
      const agree = group("I agree to the Terms and Privacy Policy.");
      set(agree && tree.find(agree, "Checkbox")[0], {
        element: (
          <input
            type="checkbox"
            className="signUpFrameCheck"
            form={FORM_ID}
            name="terms"
            aria-label="I agree to the Terms and Privacy Policy"
            required
          />
        ),
      });
      set(agree && tree.children(agree).find((node) => node.text !== null), {
        links: [
          { text: "I agree to the " },
          { text: "Terms", href: "/legal/terms" },
          { text: " and " },
          { text: "Privacy Policy", href: "/legal/privacy" },
          { text: "." },
        ],
      });
    }
    for (const button of tree.find(tree.root, "Button")) {
      const text = tree.textIn(button)?.text;
      if (text === "Create account") {
        if (isSignedIn) set(button, { href: destination, label: "Continue" });
        else {
          set(button, {
            submit: FORM_ID,
            disabled: !enabled || !isLoaded || busy,
            label: verify ? "Verify email" : "Create account",
          });
          if (verify || busy) set(tree.textIn(button), { text: busy ? "Saving…" : "Verify email" });
        }
      }
      if (text === "Sign in") set(button, { href: signIn, label: "Sign in" });
    }
    bindFooter(tree, set);
  });
  const status = !enabled ? "Account access is unavailable." : error;
  return (
    <>
      <form id={FORM_ID} onSubmit={submit} hidden />
      <div id="clerk-captcha" className="signUpCaptcha" />
      {status ? (
        <div className="figmaExactStatus" role="alert">
          {status}
        </div>
      ) : null}
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
