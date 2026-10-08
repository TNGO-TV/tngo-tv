import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

/** Personal profiles are account-private; a guessed slug grants no public projection. */
export default function ViewerPage() {
  notFound();
}
