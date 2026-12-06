import type { ReactNode } from "react";
import { FigmaPageFrame as PageFrame } from "../figma-page-frame";
import { visitorViewRequired } from "../../lib/server/public-visitor";
import { getCustomerContext } from "../../lib/server/customer-context";
import { VisitorView } from "./visitor-navigation";

export async function FigmaPageFrame({ children }: { children: ReactNode }) {
  const studioHost = Boolean(getCustomerContext()?.studioHost);
  const frame = <PageFrame studioHost={studioHost}>{children}</PageFrame>;
  return !studioHost && (await visitorViewRequired()) ? <VisitorView>{frame}</VisitorView> : frame;
}
