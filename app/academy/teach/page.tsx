import type { Metadata } from "next";
import { PageHead } from "../../ui/page-head";
import { TeachSignUpForm } from "./teach-sign-up-form";

export const metadata: Metadata = {
  title: "Teach on TNGO | TNGO Academy",
  alternates: { canonical: "/academy/teach" },
};

const POINTS = [
  ["Structured courses", "Publish chaptered video, documents, quizzes and interactive lessons."],
  [
    "Direct to shooters",
    "Build an audience of shooters looking for serious, hands-on instruction.",
  ],
  ["Your channel", "Teach in the Academy channel that fits your discipline."],
] as const;

/** The instructor application. The route is for signed-in members (lib/domain/access.ts):
 * a visitor creates an account at /sign-up and comes back here. Onboarding follows. */
export default function TeachOnTngoPage() {
  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: "Teach on TNGO" }]}
        eyebrow="Teach on TNGO"
        title="Teach on TNGO"
        lede="Tell us about your background and the course you want to build."
      />
      <section className="tv-section">
        <div className="tv-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,620px)]">
          <ul className="grid content-start gap-4">
            {POINTS.map(([title, text]) => (
              <li key={title} className="tv-panel">
                <h2 className="text-base font-bold text-white">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-tv-muted">{text}</p>
              </li>
            ))}
          </ul>
          <TeachSignUpForm />
        </div>
      </section>
    </main>
  );
}
