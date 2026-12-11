import { PublicAnchor } from "../visitor-navigation";
import { ChannelLinkIcons } from "../channels/visitor-channel-links";
import type { ChannelLink } from "../channels/channel-link-icons";

/**
 * The brand page's "Website" and "Contact" buttons. Website opens the
 * brand's site; Contact opens the brand's other links as the shared link icons. Visitors get
 * the same controls without clickable destinations, as everywhere else.
 */
export function BrandContactAction({
  action,
  links,
  owner,
  slug,
  panelId,
}: {
  action: "Website" | "Contact";
  links: ChannelLink[];
  owner: string;
  slug: string;
  panelId: string;
}) {
  if (action === "Website") {
    const site = links.find((link) => link.label === "Website");
    if (!site) return null;
    return (
      <PublicAnchor
        className="tv-btn-ghost"
        href={site.href}
        section="brand_page"
        linkType="brand_website"
        entityName={owner}
        entityId={`channel:${slug}`}
        aria-label={`${owner}: Website`}
      >
        Website
      </PublicAnchor>
    );
  }
  const contact = links.filter((link) => link.label !== "Website");
  if (!contact.length) return null;
  return (
    <>
      <button type="button" className="tv-btn-ghost" popoverTarget={panelId}>
        Contact
      </button>
      <div
        id={panelId}
        className="brandContactPanel tv-panel"
        popover="auto"
        aria-label={`${owner}: Contact`}
      >
        <ChannelLinkIcons links={contact} owner={owner} slug={slug} brand />
      </div>
    </>
  );
}
