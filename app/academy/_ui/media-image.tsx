"use client";
import { useState } from "react";
/** Only display originals matching their tile. Never crop or letterbox an incompatible cover. */
export function AcademyMediaImage({ src, ratio }: { src: string; ratio: number }) {
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");
  if (state === "invalid") return null;
  return <span className="acVerifiedMedia" style={{ visibility: state === "ready" ? "visible" : "hidden", aspectRatio: ratio }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt="" loading="lazy" onLoad={(event) => { const image = event.currentTarget; setState(Math.abs(image.naturalWidth - image.naturalHeight * ratio) <= 1 ? "ready" : "invalid"); }} onError={() => setState("invalid")} />
  </span>;
}
