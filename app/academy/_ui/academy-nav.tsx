"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { academyChannels, academyChannelPath } from "../../../lib/domain/academy-layout";

export function AcademyNav() {
  const path = usePathname() ?? "";
  const current = (href: string) =>
    path === href || path.startsWith(href + "/") ? "page" : undefined;
  return (
    <nav className="taNav" aria-label="Academy">
      <Link href="/academy" aria-current={path === "/academy" ? "page" : undefined}>
        Academy
      </Link>
      {academyChannels.map((channel) => {
        const href = academyChannelPath(channel.slug);
        return (
          <Link key={channel.slug} href={href} aria-current={current(href)}>
            {channel.name}
          </Link>
        );
      })}
      <Link href="/academy/library" aria-current={current("/academy/library")}>
        My learning
      </Link>
      <Link className="isTeach" href="/academy/teach" aria-current={current("/academy/teach")}>
        Teach on TNGO
      </Link>
    </nav>
  );
}
