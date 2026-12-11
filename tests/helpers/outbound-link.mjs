import { createContext, useContext } from "react";
import { load } from "../support/page-fixture.mjs";
export async function fixtureOutboundLink() {
  const domain = await load("lib/domain/outbound-link.ts");
  return (await load("app/outbound-link.tsx", { ...domain, createContext, useContext }))
    .OutboundLink;
}
