"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";

function normalize(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

const FORM_ID = "activate-television";

/** /activate is the approved Television code frame: the code field and Approve television post
 * to the device authorisation API; Device connected shows the approved television. */
export default function ActivationForm({
  initialCode,
  layouts,
}: {
  initialCode: string;
  layouts: RouteLayouts;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [code, setCode] = useState(normalize(initialCode));
  const [approved, setApproved] = useState<{ deviceName: string; platform: string } | null>(null);

  const approve = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const userCode = normalize(String(new FormData(event.currentTarget).get("userCode") ?? ""));
    setCode(userCode);
    if (userCode.length !== 8) {
      setError("Enter the 8-character code.");
      return;
    }
    setWorking(true);
    setError("");
    setNeedsSignIn(false);
    try {
      const response = await fetch("/api/v1/device-authorizations/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode }),
      });
      const payload = (await response.json()) as {
        status?: string;
        message?: string;
        deviceName?: string;
        platform?: string;
      };
      if (!response.ok) {
        setNeedsSignIn(response.status === 401);
        throw new Error(
          typeof payload?.message === "string"
            ? payload.message
            : "The television could not be approved.",
        );
      }
      if (
        payload?.status !== "approved" ||
        typeof payload.deviceName !== "string" ||
        typeof payload.platform !== "string"
      ) {
        throw new Error("Approval could not be confirmed. Keep this code and try again.");
      }
      setApproved({ deviceName: payload.deviceName, platform: payload.platform });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The television could not be approved.");
    } finally {
      setWorking(false);
    }
  };

  const bindings = bindDevices(layouts, (tree, set) => {
    const card = tree.section("Television code");
    if (card) {
      set(tree.find(card, "Input")[0], {
        input: {
          form: FORM_ID,
          name: "userCode",
          label: "Television code",
          value: code,
          autoComplete: "one-time-code",
          required: true,
        },
      });
      set(tree.find(card, "Button")[0], {
        submit: FORM_ID,
        disabled: working,
        label: "Approve television",
      });
    }
    const connected = tree.section("Device connected");
    const detail = connected && tree.children(connected).filter((node) => node.text !== null)[1];
    if (approved && detail)
      set(detail, { text: `${approved.deviceName} is approved. Return to the television.` });
    bindFooter(tree, set);
  });

  return (
    <>
      <form id={FORM_ID} onSubmit={approve} hidden />
      {error ? (
        <div className="figmaExactStatus" role="alert">
          {error}
          {needsSignIn ? (
            <Link href={`/sign-in?return_to=${encodeURIComponent(`/activate?code=${code}`)}`}>
              Sign in
            </Link>
          ) : null}
        </div>
      ) : null}
      <FigmaLayoutView layouts={layouts} bindings={bindings} />
    </>
  );
}
