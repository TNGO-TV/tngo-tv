import type { ReactNode } from "react";
import { FigmaPageFrame as PageFrame } from "../figma-page-frame";
import { visitorViewRequired } from "../../lib/server/public-visitor";
import { VisitorView } from "./visitor-navigation";

export async function FigmaPageFrame({ children }: { children: ReactNode }) {
  const frame = <PageFrame>{children}</PageFrame>;
  return (await visitorViewRequired(new Request("https://tngo.tv/"))) ? (
    <VisitorView>{frame}</VisitorView>
  ) : (
    frame
  );
}
