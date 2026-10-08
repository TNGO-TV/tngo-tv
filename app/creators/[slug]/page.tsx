import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Creator workspaces and submissions remain available in Channel Studio.
 * A slug alone is not an approved public identity. Connect a reviewed public
 * profile projection before rendering this route; the separate example stays intact.
 */
export default function CreatorChannelPage() {
  notFound();
}
