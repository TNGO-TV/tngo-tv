import React from "react";
import { load } from "../helpers/studios-fixture.mjs";

const Link = ({ children, prefetch: _prefetch, ...props }) =>
  React.createElement("a", props, children);

const { CardRow } = await load("app/ui/card-row.tsx", { ...React, React });
const page = await load("app/ui/photo-page.tsx", { React, Link, CardRow });
const { AcademyChannelRow } = await load("app/academy/_ui/channel-row.tsx", {
  React,
  Link,
  CardRow,
  ...page,
  ...(await load("app/academy/_ui/channel-photos.ts")),
  ...(await load("lib/domain/academy-layout.ts")),
});

/** The real page components from app/ui/photo-page.tsx and the Academy's card row, with a plain
 * link. */
export const photoPage = { ...page, CardRow, AcademyChannelRow };
