import React from "react";
import { academyChannelPath, type academyChannels } from "../../../lib/domain/academy-layout";
import type { PublicAcademyBanner } from "../../../lib/server/academy-banners";
import { CardRow } from "../../ui/card-row";
import { Photo } from "../../ui/photo-page";
import Link from "../../visitor-navigation";
import { academyChannelPhoto } from "./channel-photos";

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
              <p>{channel.description}</p>
            </Link>
          </li>
        );
      })}
    </CardRow>
  );
}
