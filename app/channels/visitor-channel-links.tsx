"use client";
import { ChannelLinkIcons as MemberLinks, type ChannelLink } from "./channel-link-icons";
import { useVisitor } from "../figma-layouts/visitor-navigation";
export function ChannelLinkIcons({ links, owner }: { links: ChannelLink[]; owner: string }) {
  if (!useVisitor()) return <MemberLinks links={links} owner={owner} />;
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
