"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TemplatesNavigationBand } from "./templates-navigation-band";
import { AccountNavigation } from "../../account/account-panel";
import { StudioNavigation } from "../studio-navigation";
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
  const { device, width } = useViewport();
  const [previews, setPreviews] = useState<string[]>([]);
  const browserRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const browser = browserRef.current;
    if (!browser) return;
    function updatePreviews() {
      if (!browser) return;
      const open = browser.open
        ? browser.querySelectorAll<HTMLDetailsElement>(".templateArea[open] .templatePreview[open]")
        : [];
      setPreviews(
        Array.from(open, (preview) => {
          const audience = preview.closest<HTMLDetailsElement>(".templateArea")!;
          return `Template · ${preview.dataset.template}  /  Audience · ${audience.dataset.audience}`;
        }),
      );
    }
    browser.addEventListener("toggle", updatePreviews, true);
    return () => browser.removeEventListener("toggle", updatePreviews, true);
  }, []);
  const layout = (layouts as unknown as RouteLayouts)[device];
  const tree = frameTree(layout);
  const [header, , bottom] = tree.children(tree.root);
  const content = tree.section("Content")!;
  const [eyebrow, title, catalogue, sections, prompts, footer] = tree.children(content);
  const [catalogueTitle, table] = tree.children(catalogue);
  const [columns, ...rows] = tree.children(table);
  const footerLine = tree.textIn(footer)!;

  return (
    <>
      <TemplatesNavigationBand layout={layout} band={header} width={width} device={device} />
      <main className="studioDirectory templateWorkspace" data-figma-node={content.id}>
        <p data-figma-node={eyebrow.id}>{eyebrow.text}</p>
        <details className="templateOperatorTools">
          <summary>Studio navigation</summary>
          <StudioNavigation inTemplates />
          <AccountNavigation />
        </details>
        <h1 style={{ height: title.box?.[3] }} data-figma-node={title.id}>
          {title.text}
        </h1>
        <section aria-labelledby="templates-catalogue" data-figma-node={catalogue.id}>
          <h2
            id="templates-catalogue"
            style={{ minHeight: catalogueTitle.box?.[3] }}
            data-figma-node={catalogueTitle.id}
          >
            {catalogueTitle.text}
          </h2>
          <div data-figma-node={table.id}>
            <p
              className="templateColumns"
              style={{ minHeight: columns.box?.[3] }}
              data-figma-node={columns.id}
            >
              {columns.text}
            </p>
            {Array.from({ length: Math.max(rows.length, previews.length) }, (_, index) => {
              const row = rows[index];
              const line = row && tree.textIn(row);
              return (
                <div key={index} className="templateRecord" data-figma-node={row?.id}>
                  <p style={{ minHeight: line?.box?.[3] }} data-figma-node={line?.id}>
                    {previews[index] ?? line?.text}
                  </p>
                </div>
              );
            })}
          </div>
          <details className="templateBrowser" ref={browserRef}>
            <summary>Browse templates</summary>
            {children}
            {audiences.map((area) => (
              <details key={area.audience} className="templateArea" data-audience={area.label}>
                <summary>{area.label}</summary>
                <div id={`${area.audience}-templates`} className="templateCardGrid">
                  <p>{area.description}</p>
                  {area.templates}
                </div>
              </details>
            ))}
          </details>
        </section>
        {[sections, prompts].map((panel) => {
          const [heading, placeholder] = tree.children(panel);
          return (
            <section
              key={panel.id}
              data-empty-guidance={panel === sections ? "sections" : "prompts"}
              data-figma-node={panel.id}
            >
              <h2 style={{ minHeight: heading.box?.[3] }} data-figma-node={heading.id}>
                {heading.text}
              </h2>
              <p style={{ minHeight: placeholder.box?.[3] }} data-figma-node={placeholder.id}>
                {placeholder.text}
              </p>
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
      {bottom && (
        <TemplatesNavigationBand layout={layout} band={bottom} width={width} device={device} />
      )}
    </>
  );
}
