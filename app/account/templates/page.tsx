import { requireCustomerUser } from "../../customer-auth";
import { getPageTemplateWorkspaces } from "../../../lib/server/page-template-workspaces";
import { PageHead } from "../../ui/page-head";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My pages & templates | TNGO TV",
  robots: { index: false, follow: false },
};
type Row = { key: string; text: string; href?: string; label: string };

/** Your pages & workspaces: one line per page template (and per channel the account works
 * in), Open workspace, and Manage my private profile. */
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
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        narrow
        crumbs={[{ label: "Account", href: "/account" }, { label: "My pages & templates" }]}
        eyebrow="Member account"
        title="My pages & templates"
      >
        <div className="tv-actions mt-6">
          {workspace ? (
            <a className="tv-btn-lime" href={workspace.href}>
              {workspace.label}
            </a>
          ) : (
            <a className="tv-btn-lime" href="/enquire?intent=creator">
              Ask TNGO for a workspace
            </a>
          )}
          <a className="tv-btn-ghost" href="/account/community">
            Manage my private profile
          </a>
        </div>
      </PageHead>
      <section className="tv-section" aria-labelledby="templates-list">
        <div className="tv-container tv-container--narrow">
          <h2 id="templates-list" className="tv-h2">
            Pages
          </h2>
          {rows.length ? (
            <ul className="mt-6 grid gap-3">
              {rows.map((row) => (
                <li key={row.key} className="tv-panel text-sm text-white">
                  {row.href ? (
                    <a href={row.href} aria-label={row.label} className="hover:text-tv-lime">
                      {row.text}
                    </a>
                  ) : (
                    row.text
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="tv-empty mt-6">You have no pages yet.</p>
          )}
        </div>
      </section>
    </main>
  );
}
