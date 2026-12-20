"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Recovery deliberately reloads the document. */
import { useReloadOnceAfterError } from "./error-recovery";
export default function PageError({ error }: { error?: Error }) {
  useReloadOnceAfterError(error);
  return (
    <main
      style={{
        maxWidth: 640,
        margin: "8vh auto",
        padding: 24,
        fontFamily: "Barlow, Arial, sans-serif",
        lineHeight: 1.6,
      }}
      aria-labelledby="page-error-title"
    >
      <p>TNGO TV</p>
      <h1 id="page-error-title">This page could not load.</h1>
      <p>Please try again. If the problem continues, return to the homepage.</p>
      <button type="button" onClick={() => window.location.reload()}>
        Try again
      </button>{" "}
      <a href="/">Return to TNGO home</a>
    </main>
  );
}
