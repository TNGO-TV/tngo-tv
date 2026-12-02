"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useViewport } from "../../device-hint";
import { frameTree, linkLine } from "../../figma-layouts/bind";
import layouts from "../../figma-layouts/data/studio--templates.json";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { footerRoutes } from "../../figma-layouts/footer";

type Audience = { audience: string; label: string; description: string; templates: ReactNode };

export function TemplatesFrame({
  audiences,
  children,
}: {
  audiences: Audience[];
  children: ReactNode;
}) {
  const { device } = useViewport();
  const tree = frameTree((layouts as unknown as RouteLayouts)[device]);
  const content = tree.section("Content")!;
  const [eyebrow, title, catalogue, sections, prompts, footer] = tree.children(content);
  const [catalogueTitle, table] = tree.children(catalogue);
  const [columns, ...rows] = tree.children(table);
  const footerLine = tree.textIn(footer)!;

  return (
    <main className="studioDirectory templateWorkspace" data-figma-node={content.id}>
      <p data-figma-node={eyebrow.id}>{eyebrow.text}</p>
      <h1 data-figma-node={title.id}>{title.text}</h1>
      <section aria-labelledby="templates-catalogue" data-figma-node={catalogue.id}>
        <h2 id="templates-catalogue" data-figma-node={catalogueTitle.id}>
          {catalogueTitle.text}
        </h2>
        <div data-figma-node={table.id}>
          <p className="templateColumns" data-figma-node={columns.id}>
            {columns.text}
          </p>
          {audiences.map((area, index) => {
            const row = rows[index];
            const line = row && tree.textIn(row);
            return (
              <details key={area.audience} className="templateArea" data-figma-node={row?.id}>
                <summary>
                  <span data-figma-node={line?.id}>{area.label}</span>
                </summary>
                <div id={`${area.audience}-templates`} className="templateCardGrid">
                  <p>{area.description}</p>
                  {area.templates}
                </div>
              </details>
            );
          })}
        </div>
        {children}
      </section>
      {[sections, prompts].map((panel) => {
        const [heading, placeholder] = tree.children(panel);
        return (
          <section
            key={panel.id}
            data-empty-guidance={panel === sections ? "sections" : "prompts"}
            data-figma-node={panel.id}
          >
            <h2 data-figma-node={heading.id}>{heading.text}</h2>
            <p data-figma-node={placeholder.id}>{placeholder.text}</p>
          </section>
        );
      })}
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
