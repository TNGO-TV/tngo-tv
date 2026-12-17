"use client";
import "./skip-link.css";
export function SkipLink() {
  return (
    <a
      className="tngoSkipLink"
      href="#tngo-main-content"
      onClick={(event) => {
        const main = document.querySelector<HTMLElement>("main");
        if (main) {
          event.preventDefault();
          main.tabIndex = -1;
          main.focus();
          main.scrollIntoView({ block: "start" });
        }
      }}
    >
      Skip to main content
    </a>
  );
}
