import type { ReactNode } from "react";
import { visitorViewRequired } from "../lib/server/public-visitor";
import { SiteChrome } from "./site-chrome";
import { VisitorView } from "./visitor-navigation";

/** Every page's frame: the one site header, and for signed-out visitors the Join prompts. */
export async function SiteFrame({ children }: { children: ReactNode }) {
  const frame = <SiteChrome>{children}</SiteChrome>;
  return (await visitorViewRequired()) ? <VisitorView>{frame}</VisitorView> : frame;
}
