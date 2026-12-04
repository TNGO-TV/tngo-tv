"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type BrandChannelLink = {
  slug: string;
  name: string;
  channelPath: string;
};

export function BrandChannelSwitcher({ channels }: { channels: BrandChannelLink[] }) {
  const pathname = usePathname();
  const currentChannel = channels.find(
    (channel) => pathname === channel.channelPath || pathname.startsWith(`${channel.channelPath}/`),
  );
  return (
    <nav className="brandChannelSwitcher" aria-label="Brand channels">
      <Link href="/brands" aria-current={pathname === "/brands" ? "page" : undefined}>
        All brands
      </Link>
      {channels.length > 0 && (
        <label className="brandChannelSelect">
          Brand
          <select
            value={currentChannel?.channelPath ?? ""}
            onChange={(event) => {
              const channel = channels.find((item) => item.channelPath === event.target.value);
              if (channel) window.location.assign(channel.channelPath);
            }}
          >
            <option value="" disabled>
              Choose a brand
            </option>
            {channels.map((channel) => (
              <option key={channel.slug} value={channel.channelPath}>
                {channel.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </nav>
  );
}
