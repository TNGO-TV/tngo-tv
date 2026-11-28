"use client";
import { BrandFollow as MemberFollow } from "./brand-follow";
import { joinCommand, useVisitor } from "../figma-layouts/visitor-navigation";
export function BrandFollow({ slug, name }: { slug: string; name: string }) {
  if (!useVisitor()) return <MemberFollow slug={slug} />;
  return (
    <button
      {...joinCommand}
      data-tv-focus=""
      data-member-action="follow"
      type="button"
      className="channelButton"
      aria-label={`Join TNGO to follow ${name}.`}
    >
      Follow
    </button>
  );
}
