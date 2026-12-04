import type { ReactNode } from "react";

// Retain the existing App Router layout segments. The Worker authorizes the request.
export default function MemberDestination({ children }: { children: ReactNode }) {
  return children;
}
