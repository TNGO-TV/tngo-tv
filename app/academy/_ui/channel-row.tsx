import React from "react";
import {
  academyChannelPath,
  type AcademyChannelSlug,
  type academyChannels,
} from "../../../lib/domain/academy-layout";
import type { PublicAcademyBanner } from "../../../lib/server/academy-banners";
import { CardRow } from "../../ui/card-row";
import { Photo } from "../../ui/photo-page";
import Link from "../../visitor-navigation";
import { academyChannelPhoto } from "./channel-photos";

/** One short line for each card. The channel's own page carries the full description. */
const CARD_LINES: Record<AcademyChannelSlug, string> = {
  "firearms-101": "Safe handling, storage and cleaning.",
  "skills-and-training": "Grip, recoil control and timed drills.",
  gunsmith: "Maintenance, barrels and optics.",
  "sport-shooting": "Rifle, pistol, 3-Gun and clays.",
  "advanced-skills": "Wind calls, barricades and movement.",
};

/** The Academy's channels in one row that is swiped or dragged. */
export function AcademyChannelRow({
  label,
  channels,
  banners = {},
}: {
  label: string;
  channels: ReadonlyArray<(typeof academyChannels)[number]>;
  banners?: Record<string, PublicAcademyBanner | undefined>;
}) {
  return (
    <CardRow label={label} columns={3.3}>
      {channels.map((channel) => {
        const banner = banners[channel.slug];
        return (
          <li key={channel.slug}>
            <Link prefetch={false} href={academyChannelPath(channel.slug)} className="photoCard">
              <span className="photoCardMedia">
                {banner ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={banner.imageUrl} alt={banner.altText || channel.name} loading="lazy" />
                ) : (
                  <Photo
                    photo={academyChannelPhoto(channel.slug)}
                    sizes="(min-width: 900px) 30vw, 82vw"
                  />
                )}
              </span>
              <h3>{channel.name}</h3>
              <p>{CARD_LINES[channel.slug]}</p>
            </Link>
          </li>
        );
      })}
    </CardRow>
  );
}
