import type { ReactNode } from "react";
import { AccessShell } from "../access-kit/access-shell";

/** A membership step after sign-up (checkout, verification, welcome) on the shared access screen. */
export function JoinScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AccessShell eyebrow="TNGO membership" title={title}>
      <div className="ax-card joinStage">{children}</div>
    </AccessShell>
  );
}
