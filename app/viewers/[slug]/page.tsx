import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Personal profiles are account-private; saving one never allocates a public slug. Every
 * /viewers address is not found (404) and shows the approved private-profile frame. */
export default function ViewerPage() {
  notFound();
}
