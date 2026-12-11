import { PublicAnchor } from "../visitor-navigation";
import { ChannelLinkIcon, type ChannelLink } from "../channels/channel-link-icons";

/**
 * A brand's header actions beside Follow: Buy Now, Catalogue and Product Manuals as buttons,
 * then its Instagram, YouTube, X and Facebook as round icons. Visitors get the same controls;
 * pressing one offers them membership, as other member-only links do.
 */
export function BrandHeaderLinks({
  shop,
  social,
  owner,
  slug,
}: {
  shop: readonly ChannelLink[];
  social: readonly ChannelLink[];
  owner: string;
  slug: string;
}) {
  if (!shop.length && !social.length) return null;
  return (
    <>
      {shop.length ? (
        <div className="brandShopLinks">
          {shop.map((link) => (
            <PublicAnchor
              key={link.label}
              className="tv-btn-ghost"
              href={link.href}
              section="brand_page"
              linkType="brand_website"
              entityName={owner}
              entityId={`channel:${slug}`}
              forceJoin
              aria-label={`${owner}: ${link.label}`}
            >
              {link.label}
            </PublicAnchor>
          ))}
        </div>
      ) : null}
      {social.length ? (
        <div className="brandSocialLinks" aria-label={`${owner} on social media`}>
          {social.map((link) => (
            <PublicAnchor
              key={link.label}
              href={link.href}
              section="brand_page"
              linkType="brand_website"
              entityName={owner}
              entityId={`channel:${slug}`}
              forceJoin
              title={link.label}
              aria-label={`${owner} on ${link.label}`}
            >
              <ChannelLinkIcon link={link} size={20} />
            </PublicAnchor>
          ))}
        </div>
      ) : null}
    </>
  );
}
