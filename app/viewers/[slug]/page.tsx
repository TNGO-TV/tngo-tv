import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Personal profiles are account-private; saving one never allocates a public slug. */
export default function ViewerPage() {
  notFound();
}
