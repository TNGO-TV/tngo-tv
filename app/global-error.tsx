"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Recovery must work without application routing or session providers. */
import { useReloadOnceAfterError } from "./error-recovery";
export default function GlobalError({ error }: { error?: Error }) {
  useReloadOnceAfterError(error);
  return (
    <html lang="en">
      <head>
        <title>TNGO TV — Please try again</title>
        <meta name="robots" content="noindex,nofollow" />
      </head>
      <body
        style={{
          margin: 0,
          background: "#101511",
          color: "#ffffff",
          fontFamily: "Barlow, Arial, sans-serif",
          lineHeight: 1.6,
        }}
      >
        <main
          style={{ maxWidth: 640, margin: "8vh auto", padding: 24 }}
          aria-labelledby="global-error-title"
        >
          <p>TNGO TV</p>
          <h1 id="global-error-title">TNGO could not load this page.</h1>
          <p>Please try again, or return to the homepage.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ padding: 12, font: "inherit" }}
          >
            Try again
          </button>{" "}
          <a href="/" style={{ color: "inherit", display: "inline-block", padding: 12 }}>
            Return to TNGO home
          </a>
        </main>
      </body>
    </html>
  );
}
