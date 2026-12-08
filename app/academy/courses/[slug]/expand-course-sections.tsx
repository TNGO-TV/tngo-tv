"use client";

/** Opens every module of the course outline. */
export function ExpandCourseSections() {
  return (
    <button
      type="button"
      className="tv-btn-ghost"
      onClick={(event) => {
        event.currentTarget
          .closest("section")
          ?.querySelectorAll<HTMLDetailsElement>("details")
          .forEach((section) => {
            section.open = true;
          });
      }}
    >
      Expand all
    </button>
  );
}
