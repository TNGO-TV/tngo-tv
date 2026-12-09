import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { PageHead } from "../ui/page-head";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Shooting Sports on TNGO TV.",
};

const AREAS = [
  ["Match coverage", "Films and Stories from the line."],
  ["Competitors", "The shooters, their gear and how they got there."],
  ["Calendar", "Every match we cover, month by month."],
] as const;

export default function ShootingSportsPage() {
  return (
    <main id="main-content" className="tv-surface">
      <AgeGateBoundary />
      <PageHead
        eyebrow="Shooting sports"
        title="Beyond the score."
        lede="Competition, people and perspective. Match coverage, competitor stories and the sporting calendar."
      />
      <section className="tv-section">
        <div className="tv-container grid gap-6 md:grid-cols-3">
          {AREAS.map(([title, text]) => (
            <section key={title} className="tv-panel">
              <h2 className="mb-2 text-lg font-bold">{title}</h2>
              <p className="text-tv-muted">{text}</p>
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
