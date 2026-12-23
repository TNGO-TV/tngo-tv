import React from "react";
import { load } from "../helpers/studios-fixture.mjs";

const Link = ({ children, prefetch: _prefetch, ...props }) =>
  React.createElement("a", props, children);

/** The real page components from app/ui/photo-page.tsx, with a plain link. */
export const photoPage = await load("app/ui/photo-page.tsx", { React, Link });
