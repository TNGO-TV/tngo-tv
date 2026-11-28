import { requireCustomerUser } from "../../customer-auth";
import { getPageTemplateWorkspaces } from "../../../lib/server/page-template-workspaces";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import layouts from "../../figma-layouts/data/account--templates.json";
import "./templates.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My pages & templates | TNGO",
  robots: { index: false, follow: false },
};
type Row = { key: string; text: string; href?: string; label: string };

/** The approved Your pages & workspaces frame (360:5112 family): one record per page template
 * (and per channel the account works in), Open workspace, and Manage my private profile. */
export default async function PageTemplatesPage() {
  const user = await requireCustomerUser("/account/templates");
  const workspaces = await getPageTemplateWorkspaces(user);
  const rows: Row[] = workspaces.flatMap(({ template, channels, actions }) => {
    const visibility =
      template.visibility === "private" ? "Private to you" : "Shared page structure";
    if (channels.length)
      return channels.map((channel) => ({
        key: `${template.kind}-${channel.id}`,
        text: [template.label, visibility, `${channel.name} (${channel.role})`].join("  ·  "),
        href: channel.actions[0]?.href,
        label: `${channel.actions[0]?.label ?? template.label}: ${channel.name}`,
      }));
    return [
      {
        key: template.kind,
        text: [template.label, visibility, actions[0]?.label ?? "No workspace yet"].join("  ·  "),
        href: actions[0]?.href,
        label: actions[0]?.label ?? template.label,
      },
    ];
  });
  const workspace = workspaces
    .flatMap((item) => item.channels.flatMap((channel) => channel.actions))
    .find((action) => action.mode === "read");
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    const table = tree
      .descendants(tree.root)
      .find((node: LayoutNode) => node.name === "Data table");
    const header = table && tree.children(table).find((node) => node.text !== null);
    const record =
      table && tree.children(table).find((node) => node.name.startsWith("Record placeholder"));
    const line = record && tree.children(record).find((node) => node.text !== null);
    if (table && header && record && line)
      set(table, {
        listLayout: { grow: true },
        list: [
          { key: "header", template: header.id },
          ...rows.map((row) => ({
            key: row.key,
            template: record.id,
            bindings: {
              [record.id]: row.href ? { href: row.href, label: row.label } : {},
              [line.id]: { text: row.text },
            },
          })),
        ],
      });
    for (const button of tree.find(tree.root, "Button")) {
      const label = tree.textIn(button)?.text;
      if (label === "Open workspace")
        set(
          button,
          workspace
            ? { href: workspace.href, label: workspace.label }
            : {
                href: "/enquire?intent=creator",
                label: "Open workspace: ask TNGO for a workspace",
              },
        );
      if (label === "Manage my private profile") set(button, { href: "/account/community", label });
    }
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
