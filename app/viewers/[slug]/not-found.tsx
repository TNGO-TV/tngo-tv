import Link from "next/link";
import { PageHead } from "../../ui/page-head";

/** /viewers/[slug]: personal profiles are account-private. */
export default function PrivateProfileNotFound() {
  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        narrow
        eyebrow="Private profile"
        title="Page not found"
        lede="Personal profiles are account-private."
      >
        <div className="tv-actions">
          <Link className="tv-btn-lime" href="/account" prefetch={false}>
            Your account
          </Link>
          <Link className="tv-btn-ghost" href="/" prefetch={false}>
            Home
          </Link>
        </div>
      </PageHead>
    </main>
  );
}
