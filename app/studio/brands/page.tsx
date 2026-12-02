"use client";

import Link from "next/link";
import { useViewport } from "../../device-hint";
import { frameTree, linkLine } from "../../figma-layouts/bind";
import { footerRoutes } from "../../figma-layouts/footer";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--brands.json";
import "./brands.css";

const destinations: Record<string, string> = {
  "Manage capacity": "/studio/brands/capacity",
  "Open Channel Studio": "/channel-studio",
  "Upload media": "/studio/intake",
  "Review media": "/studio/media-review",
  "Open enquiries": "/studio/enquiries",
};
export default function BrandsStudio() {
  const { device } = useViewport();
  const tree = frameTree((layouts as unknown as RouteLayouts)[device]);
  const content = tree.section("Content")!;
  const [eyebrow, heading, ...sections] = tree.children(content);
  return (
    <main className="studioBrandsDirectory" data-figma-node={content.id}>
      <p data-figma-node={eyebrow.id}>{eyebrow.text}</p>
      <h1 data-figma-node={heading.id}>{heading.text}</h1>
      {sections.map((section) => {
        const [title, actions] = tree.children(section);
        if (tree.base(section) === "Footer")
          return (
            <footer key={section.id} data-figma-node={section.id}>
              <p data-figma-node={title.id}>
                {linkLine(title.text ?? "", footerRoutes).map((part, index) =>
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
          );
        const [button] = tree.children(actions);
        const label = tree.textIn(button)!;
        return (
          <section key={section.id} data-figma-node={section.id}>
            <h2 style={{ minHeight: title.box?.[3] }} data-figma-node={title.id}>
              {title.text}
            </h2>
            <div data-figma-node={actions.id}>
              <Link data-figma-node={button.id} href={destinations[label.text!]} prefetch={false}>
                <span data-figma-node={label.id}>{label.text}</span>
              </Link>
            </div>
          </section>
        );
      })}
    </main>
  );
}
