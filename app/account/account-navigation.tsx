"use client";

import { createContext, useContext, type ReactNode } from "react";

export const CustomerNavigation = createContext<ReactNode>(null);

export function AccountNavigation() {
  return useContext(CustomerNavigation) ?? <><a href="/account">My account</a><a className="join" href="/sign-up">Join TNGO</a></>;
}
