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
    <main id="main-content" className="tv-surface">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: "Teach on TNGO" }]}
        eyebrow="Instructor faculty"
        title="Teach on TNGO"
        lede="Tell us about your experience and the course you want to teach. Include your contact details and a sample video."
      />
      <section className="tv-section">
        <div className="tv-container tv-container--narrow">
          <TeachSignUpForm />
        </div>
      </section>
    </main>
  );
}
