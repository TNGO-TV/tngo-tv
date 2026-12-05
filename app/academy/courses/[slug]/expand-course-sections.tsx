"use client";

export function ExpandCourseSections() {
  return (
    <button
      type="button"
      onClick={(event) => {
        const frame = event.currentTarget.closest("[data-figma-route]");
        frame?.querySelectorAll<HTMLDetailsElement>(".courseModules details").forEach((section) => {
          section.open = true;
        });
      }}
    >
      Expand all
    </button>
  );
}
