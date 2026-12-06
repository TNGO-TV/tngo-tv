"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useViewport } from "../../device-hint";
import { frameTree, linkLine } from "../../figma-layouts/bind";
import { footerRoutes } from "../../figma-layouts/footer";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--leads.json";
import { displayText } from "../../../lib/domain/wireframe-text";

/** Studio's shared shell supplies navigation. Draw the content and footer layers inside it. */
export function LeadsContent({ children }: { children: ReactNode }) {
  const { device } = useViewport();
  const tree = frameTree((layouts as unknown as RouteLayouts)[device]);
  const content = tree.section("Content")!;
  const [eyebrow, title, section, footer] = tree.children(content);
  const [heading, table] = tree.children(section);
  const [columns, ...slots] = tree.children(table);
  const footerLine = tree.textIn(footer)!;
  return (
    <main className="studioLeads" data-figma-node={content.id}>
      <p className="studioLeadsEyebrow" data-figma-node={eyebrow.id}>
        {displayText(eyebrow.text)}
      </p>
      <h1 data-figma-node={title.id}>{displayText(title.text)}</h1>
      <section data-figma-node={section.id} aria-labelledby="leads-heading">
        <h2 id="leads-heading" data-figma-node={heading.id}>
          {displayText(heading.text)}
        </h2>
        <div data-figma-node={table.id}>
          {children ?? (
            <>
              <p data-figma-node={columns.id}>{displayText(columns.text)}</p>
              {slots.map((slot) => {
                const line = tree.textIn(slot)!;
                return (
                  <div key={slot.id} className="studioLeadsSlot" data-figma-node={slot.id}>
                    <p style={{ minHeight: line.box?.[3] }} data-figma-node={line.id}>
                      {displayText(line.text)}
                    </p>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </section>
      <footer data-figma-node={footer.id}>
        <p data-figma-node={footerLine.id}>
          {linkLine(footerLine.text ?? "", footerRoutes).map((part, index) =>
            part.href ? (
              <Link key={index} href={part.href}>
                {part.text}
              </Link>
            ) : (
              part.text
            ),
          )}
        </p>
      </footer>
    </main>
  );
}
