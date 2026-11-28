"use client";
import { useSignUp } from "@clerk/react/legacy";
import { useClerk, useUser } from "@clerk/react";
import { useState, type FormEvent } from "react";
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

/** /sign-up (frames 193:411 family). The account provider owns passwords and email
 * verification; the frame's fields are its form. After Create account, Email address takes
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
  const { isLoaded, signUp } = useSignUp(),
    { setActive } = useClerk(),
    { isSignedIn } = useUser();
  const enabled = true;
  const [busy, setBusy] = useState(false),
    [verify, setVerify] = useState(false),
    [error, setError] = useState("");
  const destination = safeAccountReturnTo(returnTo);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || !isLoaded || !signUp || busy) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      if (verify) {
        const result = await signUp.attemptEmailAddressVerification({
          code: String(fields.get("code") ?? ""),
        });
        if (result.status !== "complete" || !result.createdSessionId)
          throw Error("Complete your account details.");
        await setActive({ session: result.createdSessionId });
        sessionStorage.setItem("tngo_signup_completed", "1");
        window.location.assign(destination);
      } else {
        const password = String(fields.get("password") ?? "");
        if (password !== fields.get("confirm")) throw Error("Passwords must match.");
        await signUp.create({
          emailAddress: String(fields.get("email") ?? ""),
          password,
          legalAccepted: true,
        });
        await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
        setVerify(true);
      }
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === "Passwords must match."
          ? reason.message
          : verify
            ? "Check your verification code."
            : "Check your account details.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SignUpFrameView
      returnTo={returnTo}
      enabled={enabled}
      isLoaded={isLoaded}
      isSignedIn={Boolean(isSignedIn)}
      busy={busy}
      verify={verify}
      error={error}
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
        "Password",
        "Confirm password",
        "I agree to the Terms and Privacy Policy.",
      ])
        set(group(name), { covered: true });
    } else {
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
