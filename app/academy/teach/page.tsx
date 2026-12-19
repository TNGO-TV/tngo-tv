import type { Metadata } from "next";
import { PageHead } from "../../ui/page-head";
import { TeachSignUpForm } from "./teach-sign-up-form";

export const metadata: Metadata = {
  title: "Teach on TNGO | TNGO Academy",
  alternates: { canonical: "/academy/teach" },
};

/** The instructor application. The route is for signed-in members (lib/domain/access.ts):
 * a visitor creates an account at /sign-up and comes back here. Onboarding follows. */
export default function TeachOnTngoPage() {
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: "Teach on TNGO" }]}
        eyebrow="Teach on TNGO"
        title="Teach on TNGO"
        lede="Tell us about the course you want to build."
      />
      <section className="tv-section">
        <div className="tv-container max-w-2xl">
          <TeachSignUpForm />
        </div>
      </section>
    </main>
  );
}
