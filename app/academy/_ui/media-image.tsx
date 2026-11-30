"use client";
import { useState } from "react";
import "../../editorial/media-frame.css";
import "./tiles.css";
import { Placecard } from "../../home-sections/placecard";
/** Only display originals matching their tile. Never crop or letterbox an incompatible cover. */
export function AcademyMediaImage({ src, ratio }: { src: string; ratio: number }) {
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");
  const placeholder = (
    <Placecard
      kind={ratio === 9 / 16 ? "story" : ratio === 4 / 5 ? "flare" : "image"}
      className="taMedia"
    />
  );
  if (state === "invalid") return placeholder;
  return (
    <div className="acVerifiedMedia" style={{ position: "relative", aspectRatio: ratio }}>
      {state === "loading" && placeholder}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        srcSet={`${src} 1x`}
        width={Math.round(ratio * 720)}
        height={720}
        alt=""
        loading="lazy"
        style={{
          visibility: state === "ready" ? "visible" : "hidden",
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
        onLoad={(event) => {
          const image = event.currentTarget;
          setState(
            Math.abs(image.naturalWidth - image.naturalHeight * ratio) <= 1 ? "ready" : "invalid",
          );
        }}
        onError={() => setState("invalid")}
      />
    </div>
  );
}
