"use client";
import { ChannelLinkIcons as MemberLinks, type ChannelLink } from "./channel-link-icons";
import { useVisitor } from "../visitor-navigation";
export function ChannelLinkIcons({
  links,
  owner,
  slug,
  brand,
}: {
  links: ChannelLink[];
  owner: string;
  slug?: string;
  brand?: boolean;
}) {
  if (!useVisitor()) return <MemberLinks links={links} owner={owner} slug={slug} brand={brand} />;
  return (
    <div className="channelLinkIcons" aria-label={owner + " links"}>
      {links.map((link) => (
        <span key={link.href}>
          {link.label === "Website" ? `Members can visit ${owner}'s website.` : link.label}
        </span>
      ))}
    </div>
  );
}
