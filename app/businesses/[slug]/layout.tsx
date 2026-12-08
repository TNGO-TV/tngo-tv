import type { ReactNode } from "react";
import { AgeGateBoundary } from "../../age-gate";
import "../../public-frame.css";

export default function BusinessLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      <div className="frameAccent" aria-hidden="true" />
      {children}
    </>
  );
}
