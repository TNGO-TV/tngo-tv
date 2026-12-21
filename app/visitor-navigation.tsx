"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef } from "react";
import Link from "next/link";
import { OutboundLink, useSiteOrigin } from "./outbound-link";
import { externalUrl, type ReferralPlacement } from "../lib/domain/outbound-link";
import { routeAccess } from "../lib/domain/access";

const Visitor = createContext<(() => void) | null>(null);
export const useOpenJoin = () => useContext(Visitor);
export const useVisitor = () => useOpenJoin() !== null;
const origin = "https://tngo.tv";
// Native dialog commands are usable before hydration. The capture handler supports older browsers.
export const joinCommand = { commandfor: "visitor-join", command: "show-modal" } as const;

export function visitorDestination(value: string) {
  if (value.startsWith("#flare-")) return "join";
  if (value.startsWith("#")) return "allow";
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return "external";
  }
  if (url.origin !== origin || url.username || url.password || url.pathname.startsWith("/api/"))
    return "external";
  return routeAccess(url.pathname) === "visitor" ? "allow" : "join";
}

type AnchorProps = React.ComponentProps<"a"> &
  ReferralPlacement & {
    href: string;
    prefetch?: boolean;
    lockedText?: string;
    forceJoin?: boolean;
  };
export function PublicAnchor(props: AnchorProps) {
  return <NavigationControl {...props} native />;
}
export default function PublicLink(props: AnchorProps) {
  return <NavigationControl {...props} />;
}
function NavigationControl({
  href,
  native,
  prefetch,
  lockedText,
  forceJoin,
  children,
  section = "site_link",
  linkType,
  entityId,
  entityName,
  paidPlacement,
  privateDestination,
  ...props
}: AnchorProps & { native?: boolean }) {
  const visitor = useVisitor();
  const siteOrigin = useSiteOrigin();
  const decision = visitor ? (forceJoin ? "join" : visitorDestination(href)) : "allow";
  if (decision !== "allow") {
    delete props.target;
    delete props.rel;
    delete props.onClick;
    delete props.onMouseDown;
  }
  if (decision === "external") {
    return <span {...props}>{lockedText ?? children}</span>;
  }
  if (decision === "join") {
    return (
      <a {...props} href="#visitor-join" data-visitor-join="">
        {children}
      </a>
    );
  }
  if (externalUrl(href, siteOrigin))
    return (
      <OutboundLink
        {...props}
        href={href}
        section={section}
        linkType={linkType}
        entityId={entityId}
        entityName={entityName}
        paidPlacement={paidPlacement}
        privateDestination={privateDestination}
      >
        {children}
      </OutboundLink>
    );
  if (native)
    return (
      <a {...props} href={href}>
        {children}
      </a>
    );
  return (
    <Link {...props} prefetch={prefetch} href={href}>
      {children}
    </Link>
  );
}

export function VisitorView({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const openJoin = useCallback(() => dialog.current?.showModal(), []);
  useEffect(() => {
    const openFragment = () => {
      if (location.hash === "#visitor-join" || location.hash.startsWith("#flare-"))
        dialog.current?.showModal();
    };
    openFragment();
    window.addEventListener("hashchange", openFragment);
    return () => window.removeEventListener("hashchange", openFragment);
  }, []);
  return (
    <Visitor.Provider value={openJoin}>
      <div
        className="visitorSurface"
        onClickCapture={(event) => {
          if (!(event.target instanceof Element)) return;
          const target = event.target.closest<HTMLElement>(
            "a[href],button,[data-visitor-join],[data-member-action]",
          );
          if (!target || target.closest("#visitor-join")) return;
          const href = target.getAttribute("href");
          const action =
            target.hasAttribute("data-visitor-join") ||
            Boolean(target.closest("[data-member-action]"));
          if (!action && (!href || visitorDestination(href) === "allow")) return;
          event.preventDefault();
          event.stopPropagation();
          dialog.current?.showModal();
        }}
      >
        {children}
        <dialog
          ref={dialog}
          id="visitor-join"
          className="visitorJoin"
          aria-labelledby="visitor-join-heading"
          onClick={(event) => {
            if (event.target === dialog.current) dialog.current?.close();
          }}
        >
          <div className="visitorJoinClose">
            <button
              type="button"
              aria-label="Close"
              autoFocus
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </div>
          <h2 id="visitor-join-heading">Members only.</h2>
          <p>
            Social, Stories, Flares and full Academy courses are for verified TNGO members. Free
            viewers can watch a few films a day, trailers and free Academy lessons.
          </p>
          <nav className="visitorJoinActions">
            <Link href="/sign-up">Join TNGO</Link>
            <Link href="/sign-in">Sign in</Link>
          </nav>
        </dialog>
      </div>
    </Visitor.Provider>
  );
}
