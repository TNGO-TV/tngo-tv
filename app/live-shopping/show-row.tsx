import React from "react";
import { CardRow } from "../ui/card-row";

/** One card lies on its side, so that it fills the row that three cards would. */
export function ShowRow({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactElement[];
}) {
  return (
    <section className="photoSection channelSection" aria-labelledby={id}>
      <div className={`tv-container${children.length === 1 ? " channelSingle" : ""}`}>
        <div className="channelHead">
          <h2 id={id}>{title}</h2>
        </div>
        <CardRow label={title} columns={Math.min(3, children.length)}>
          {children}
        </CardRow>
      </div>
    </section>
  );
}
