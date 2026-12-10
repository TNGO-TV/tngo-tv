import Link from "next/link";
import "./directory.css";

/** A Studio area's start page: its title and one card per job, each with its action. */
export function StudioDirectory({
  title,
  metrics,
  sections,
}: {
  title: string;
  metrics?: Array<{ label: string; value: number }>;
  sections: Array<{ title: string; action: string; href: string }>;
}) {
  return (
    <main className="studioDirectory">
      <p>TNGO Studio</p>
      <h1>{title}</h1>
      {metrics && metrics.length > 0 && (
        <div className="studioDirectoryMetrics" aria-label={`${title} metrics`}>
          {metrics.map((metric) => (
            <article key={metric.label}>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
            </article>
          ))}
        </div>
      )}
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <div>
            <Link href={section.href} prefetch={false}>
              {section.action}
            </Link>
          </div>
        </section>
      ))}
    </main>
  );
}
