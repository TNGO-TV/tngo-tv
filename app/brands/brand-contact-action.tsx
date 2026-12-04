import { PublicAnchor } from "../figma-layouts/visitor-navigation";
import { ChannelLinkIcons } from "../channels/visitor-channel-links";
import type { ChannelLink } from "../channels/channel-link-icons";

/**
 * The brand page's "Website" and "Contact" buttons (frame Contact actions). Website opens the
 * brand's site; Contact opens the brand's other links as the shared link icons. Visitors get
 * the same controls without clickable destinations, as everywhere else.
 */
export function BrandContactAction({
  action,
  links,
  owner,
  panelId,
}: {
  action: "Website" | "Contact";
  links: ChannelLink[];
  owner: string;
  panelId: string;
}) {
  if (action === "Website") {
    const site = links.find((link) => link.label === "Website");
    if (!site) return <span className="brandContactAction">Website</span>;
    return (
      <PublicAnchor
        className="brandContactAction"
        href={site.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${owner}: Website`}
      >
        Website
      </PublicAnchor>
    );
  }
  const contact = links.filter((link) => link.label !== "Website");
  if (!contact.length) return <span className="brandContactAction">Contact</span>;
  return (
    <>
      <button type="button" className="brandContactAction" popoverTarget={panelId}>
        Contact
      </button>
      <div
        id={panelId}
        className="brandContactPanel"
        popover="auto"
        aria-label={`${owner}: Contact`}
      >
        <ChannelLinkIcons links={contact} owner={owner} />
      </div>
    </>
  );
}
