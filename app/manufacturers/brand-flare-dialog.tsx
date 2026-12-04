"use client";

import { lazy, Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useVisitor } from "../figma-layouts/visitor-navigation";

const Board = lazy(() =>
  import("./brand-flares").then((module) => ({ default: module.BrandFlares })),
);
function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

export function BrandFlareDialog({
  slug,
  name,
  ids,
}: {
  slug: string;
  name: string;
  ids: string[];
}) {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  const visitor = useVisitor();
  const selected = !visitor && ids.find((id) => hash === "#flare-" + id);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!selected) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [selected]);
  if (!selected) return null;
  function close() {
    history.replaceState(history.state, "", window.location.pathname + window.location.search);
    window.dispatchEvent(new Event("hashchange"));
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="channelFlareDialog"
      aria-label={name + " Flare"}
      onCancel={close}
    >
      <button className="channelClose" aria-label="Close" onClick={close}>
        ×
      </button>
      <Suspense fallback={null}>
        <Board embedded slug={slug} brandName={name} selectedId={selected} />
      </Suspense>
    </dialog>,
    document.body,
  );
}
