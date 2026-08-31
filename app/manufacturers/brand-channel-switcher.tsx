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
  return (
    <nav className="brandChannelSwitcher" aria-label="Verified brand channels">
      <Link href="/manufacturers" aria-current={pathname === "/manufacturers" ? "page" : undefined}>All brands</Link>
      {channels.map((channel) => (
        <Link
          href={channel.channelPath}
          aria-current={pathname === channel.channelPath ? "page" : undefined}
          key={channel.slug}
        >
          {channel.name}
        </Link>
      ))}
    </nav>
  );
}
