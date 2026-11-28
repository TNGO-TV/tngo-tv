import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { visitorViewRequired } from "../../lib/server/public-visitor";

export default async function MemberDestination({ children }: { children: ReactNode }) {
  if (await visitorViewRequired(new Request("https://tngo.tv/"))) redirect("/#visitor-join");
  return children;
}
