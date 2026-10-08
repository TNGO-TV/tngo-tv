import Link from "next/link";
import { SiteHeader } from "../../site-header";
import { requireCustomerUser } from "../../customer-auth";
import { getPageTemplateWorkspaces } from "../../../lib/server/page-template-workspaces";
import "./templates.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "My pages & templates | TNGO", robots: { index: false, follow: false } };
export default async function PageTemplatesPage() {
  const user = await requireCustomerUser("/account/templates");
  const workspaces = await getPageTemplateWorkspaces(user);
  return <><SiteHeader /><main className="pageTemplates">
    <Link className="pageTemplatesBack" href="/account">← My TNGO</Link>
    <header className="pageTemplatesHeading"><p className="pageTemplatesEyebrow">YOUR PAGES & WORKSPACES</p><h1>One home.<br /><em>Your own identity.</em></h1><p>Choose the page structure for your work, then continue in the workspace connected to your account.</p></header>
    <nav className="pageTemplateJump" aria-label="Page templates">{workspaces.map(({template}) => <a key={template.kind} href={`#template-${template.kind}`}>{template.label}</a>)}</nav>
    <div className="pageTemplateGrid">{workspaces.map(({template, channels, actions, note}) => <section className="pageTemplateCard" id={`template-${template.kind}`} key={template.kind} aria-labelledby={`title-${template.kind}`}>
      <div className="pageTemplateCardTop"><p className="pageTemplatesEyebrow">{template.visibility === "private" ? "PRIVATE TO YOU" : "SHARED PAGE STRUCTURE"}</p><span aria-hidden="true">{String(workspaces.findIndex(item => item.template.kind === template.kind) + 1).padStart(2, "0")}</span></div>
      <h2 id={`title-${template.kind}`}>{template.label}</h2><p>{template.summary}</p>
      <details className="pageTemplateOutline"><summary>Explore this page structure</summary><ul>{template.sections.map(section => <li key={section.id}><strong>{section.title}</strong><span>{section.description}</span></li>)}</ul></details>
      {channels.length > 0 && <ul className="pageTemplateChannels">{channels.map(channel => <li key={channel.id}><h3>{channel.name}<span>{channel.role}</span></h3><div className="pageTemplateActions">{channel.actions.map(action => <Link href={action.href} key={action.href}>{action.label}<span aria-hidden="true"> →</span></Link>)}</div></li>)}</ul>}
      {actions.length > 0 && <div className="pageTemplateActions">{actions.map(action => <Link href={action.href} key={action.href}>{action.label}<span aria-hidden="true"> →</span></Link>)}</div>}
      <p className="pageTemplateNote">{note}</p>
    </section>)}</div>
    <footer className="pageTemplatesFooter"><p>Your assigned workspaces control what you can edit. Draft content stays private until its existing review process is complete.</p><Link href="/account/community">Manage my private profile →</Link></footer>
  </main></>;
}
