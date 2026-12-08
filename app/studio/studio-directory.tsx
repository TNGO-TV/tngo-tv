import Link from "next/link";
import "./directory.css";

/** A Studio area's start page: its title and one card per job, each with its action. */
export function StudioDirectory({
  title,
  sections,
}: {
  title: string;
  sections: Array<{ title: string; action: string; href: string }>;
}) {
  return (
    <main className="studioDirectory">
      <p>TNGO Studio</p>
      <h1>{title}</h1>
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
