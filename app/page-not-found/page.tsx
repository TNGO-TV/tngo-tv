import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import { NotFoundHeader } from "./studio-header";
import "../access-kit/access.css";
import "./not-found.css";

export const metadata: Metadata = {
  title: "Page not found | TNGO TV",
  robots: { index: false, follow: false },
};

/**
 * Page not found. The Worker renders this page, with status 404, for any document request whose
 * address is not in the route map. The site header above it comes from the root page frame.
 */
export default function PageNotFound() {
  return (
    <>
      <AgeGateBoundary />
      <NotFoundHeader />
      <main className="wl nf" id="main-content">
        <div className="nf-inner">
          <p className="nf-code" aria-hidden="true">
            404
          </p>
          <h1>Off target.</h1>
          <p className="nf-lead">This page doesn&apos;t exist.</p>
          <div className="nf-actions">
            <Link prefetch={false} className="nf-btn" href="/">
              Go home
            </Link>
            <Link prefetch={false} className="nf-btn nf-btnGhost" href="/watch">
              Watch
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
