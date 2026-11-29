"use client";
import { useSignUp } from "@clerk/react/legacy";
import { useClerk, useUser } from "@clerk/react";
import { useState, type FormEvent } from "react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import { bindDevices } from "../../figma-layouts/bind";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../../figma-layouts/figma-layout-view";
import { bindFooter } from "../academy-exact-bindings";
import data from "../../figma-layouts/data/academy--teach.json";
import { APPLICATION_PATH } from "./teach-paths";
import "./teach-frame.css";

const frames = data as unknown as RouteLayouts;
const FORM_ID = "tngo-teach-account";
const SIGN_IN_PATH = `/sign-in?return_to=${encodeURIComponent(APPLICATION_PATH)}`;

/** /academy/teach (frames 360:3843 family). "Create instructor account" is the frame's own
 * Name, Email and Password form; the account provider keeps the password and sends the email
 * code. After Continue, Email takes the code and Password the terms agreement. */
export function TeachFrame() {
  return useCustomerSessionEnabled() ? <LiveTeachFrame /> : <TeachFrameView />;
}

function LiveTeachFrame() {
  const { isLoaded, signUp } = useSignUp(),
    { setActive } = useClerk(),
    { isSignedIn } = useUser();
  const [busy, setBusy] = useState(false),
    [verify, setVerify] = useState(false),
    [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isLoaded || !signUp || busy) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      if (verify) {
        if (fields.get("terms") !== "on") throw Error("Agree to the Terms and Privacy Policy.");
        await signUp.update({ legalAccepted: true });
        const result = await signUp.attemptEmailAddressVerification({
          code: String(fields.get("code") ?? ""),
        });
        if (result.status !== "complete" || !result.createdSessionId)
          throw Error("Complete your account details.");
        await setActive({ session: result.createdSessionId });
        window.location.assign(APPLICATION_PATH);
      } else {
        await signUp.create({
          emailAddress: String(fields.get("email") ?? ""),
          password: String(fields.get("password") ?? ""),
        });
        const [firstName, ...rest] = String(fields.get("name") ?? "")
          .trim()
          .split(/\s+/);
        if (firstName)
          await signUp
            .update({ firstName, lastName: rest.join(" ") || undefined })
            .catch((reason: { errors?: Array<{ code?: string }> }) => {
              // An account provider configured without name fields keeps the account without them.
              if (!reason?.errors?.every((item) => item.code === "form_param_unknown"))
                throw reason;
            });
        await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
        setVerify(true);
      }
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === "Agree to the Terms and Privacy Policy."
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
    <TeachFrameView
      live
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
  live?: boolean;
  isLoaded?: boolean;
  isSignedIn?: boolean;
  busy?: boolean;
  verify?: boolean;
  error?: string;
  submit?: (event: FormEvent<HTMLFormElement>) => void;
};
export function TeachFrameView({
  live = false,
  isLoaded = false,
  isSignedIn = false,
  busy = false,
  verify = false,
  error = "",
  submit = (event) => event.preventDefault(),
}: ViewProps) {
  const bindings = bindDevices(frames, (tree, set) => {
    const panel = tree.section("Create instructor account");
    if (panel) {
      const items = tree.children(panel);
      // Each field is a label followed by its input.
      const field = (label: string) => {
        const at = items.findIndex((node: LayoutNode) => node.text === label);
        const input = items[at + 1];
        return at >= 0 && input && tree.base(input) === "Input"
          ? { label: items[at], input }
          : undefined;
      };
      const name = field("Name"),
        email = field("Email"),
        password = field("Password");
      if (verify) {
        set(name?.input, { covered: true });
        set(name?.label, { covered: true });
        if (email) {
          set(email.label, { text: "Verification code" });
          set(email.input, {
            input: {
              form: FORM_ID,
              name: "code",
              label: "Verification code",
              autoComplete: "one-time-code",
              required: true,
            },
          });
        }
        if (password) {
          set(password.label, {
            links: [
              { text: "I agree to the " },
              { text: "Terms", href: "/legal/terms" },
              { text: " and " },
              { text: "Privacy Policy", href: "/legal/privacy" },
              { text: "." },
            ],
          });
          set(password.input, {
            element: (
              <label className="teachFrameTerms">
                <input type="checkbox" form={FORM_ID} name="terms" required />
                <span>I agree to the Terms and Privacy Policy</span>
              </label>
            ),
          });
        }
      } else {
        set(name?.input, {
          input: {
            form: FORM_ID,
            name: "name",
            label: "Name",
            autoComplete: "name",
            required: true,
          },
        });
        set(email?.input, {
          input: {
            form: FORM_ID,
            name: "email",
            type: "email",
            label: "Email",
            autoComplete: "email",
            required: true,
          },
        });
        set(password?.input, {
          input: {
            form: FORM_ID,
            name: "password",
            type: "password",
            label: "Password",
            autoComplete: "new-password",
            required: true,
          },
        });
      }
      for (const button of tree.find(panel, "Button")) {
        const text = tree.textIn(button)?.text;
        if (text === "Continue") {
          if (isSignedIn) set(button, { href: APPLICATION_PATH, label: "Continue" });
          else {
            set(button, {
              submit: FORM_ID,
              disabled: !live || !isLoaded || busy,
              label: verify ? "Verify email" : "Continue",
            });
            if (verify || busy)
              set(tree.textIn(button), { text: busy ? "Saving…" : "Verify email" });
          }
        }
        if (text === "Sign in") set(button, { href: SIGN_IN_PATH, label: "Sign in" });
      }
    }
    bindFooter(tree, set);
  });
  const status = !live ? "Account access is unavailable." : error;
  return (
    <>
      <form id={FORM_ID} onSubmit={submit} hidden />
      <div id="clerk-captcha" className="teachFrameCaptcha" />
      {status ? (
        <div className="figmaExactStatus" role="alert">
          {status}
        </div>
      ) : null}
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
