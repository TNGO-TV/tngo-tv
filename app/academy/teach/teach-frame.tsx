"use client";

import Link from "next/link";
import { SignUp, useUser } from "@clerk/react";
import { bindDevices } from "../../figma-layouts/bind";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindFooter } from "../academy-exact-bindings";
import data from "../../figma-layouts/data/academy--teach.json";
import "./teach-frame.css";

const layouts = data as unknown as RouteLayouts;
const applicationPath = "/academy/teach?application=1";
const signInPath = "/sign-in?return_to=" + encodeURIComponent(applicationPath);

function InstructorAccount() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return null;
  if (isSignedIn)
    return (
      <Link className="taBtn" href={applicationPath}>
        Continue
      </Link>
    );
  return (
    <SignUp
      routing="hash"
      signInUrl={signInPath}
      forceRedirectUrl={applicationPath}
      signInForceRedirectUrl={applicationPath}
    />
  );
}

export function TeachFrame({ accountsEnabled }: { accountsEnabled: boolean }) {
  const bindings = bindDevices(layouts, (tree, set) => {
    const panel = tree.section("Create instructor account");
    set(panel, {
      grow: true,
      element: (
        <section className="taInstructorAccount">
          <h2>Create instructor account</h2>
          {accountsEnabled ? (
            <InstructorAccount />
          ) : (
            <Link className="taBtn" href={signInPath}>
              Sign in
            </Link>
          )}
          <Link className="taMore" href={applicationPath}>
            Apply to teach
          </Link>
        </section>
      ),
    });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={layouts} bindings={bindings} />;
}
