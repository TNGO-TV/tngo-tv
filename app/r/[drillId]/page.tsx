import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgeGateBoundary } from "../../age-gate";
import catalog from "../../../public/range-pack/v1/library.json";
import manifest from "../../../public/range-pack/manifest.json";
import { targetSheets } from "../../../lib/domain/on-the-range/pack";
export const metadata: Metadata = { title: "Range module | TNGO TV" };
export default async function RangeModulePage({
  params,
}: {
  params: Promise<{ drillId: string }>;
}) {
  const { drillId } = await params;
  if (drillId === "LOOP-PST" || drillId === "DRYFIRE") {
    const loop = catalog.dry_fire_auto_loops.find((l) => l.id === "LOOP-PST-DAILY");
    const ids =
      drillId === "LOOP-PST"
        ? (loop?.sequence.map((s) => s.drill_id) ?? [])
        : catalog.drills.filter((d) => d.track === "dry_fire").map((d) => d.id);
    return (
      <main id="main-content" className="tv-surface tv-surface-light">
        <AgeGateBoundary />
        <section className="photoSection">
          <div className="tv-container">
            <Link href="/on-the-range" className="photoLink">
              On The Range
            </Link>
            <div className="photoSectionHead">
              <h1>{drillId === "LOOP-PST" ? loop?.name : "Dry-fire library"}</h1>
            </div>
            <p>Use the TNGO app to download the offline practice pack and open the routine.</p>
            <Link className="tv-btn-lime" href="/install">
              Get the app
            </Link>
            <ul className="photoCards" data-columns="3">
              {ids.map((id) => (
                <li key={id}>
                  <Link className="photoCard" href={`/r/${id}`}>
                    <h3>{catalog.drills.find((d) => d.id === id)?.name}</h3>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
    );
  }
  const drill = catalog.drills.find((d) => d.id === drillId);
  if (!drill) notFound();
  const target = targetSheets.find((t) => t[0] === drill.target_template_id);
  const pdf = target && manifest.assets.find((a) => a.path.endsWith(`/targets/${target[1]}.pdf`));
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <section className="photoSection">
        <div className="tv-container">
          <Link href="/on-the-range" className="photoLink">
            On The Range
          </Link>
          <div className="photoSectionHead">
            <h1>{drill.name}</h1>
          </div>
          <p>
            {drill.id} · {drill.platform.replace(/_/g, " ")} · {drill.round_count} rounds
          </p>
          <p>
            Use the installed TNGO app for the offline library, range timer and personal journal.
          </p>
          <Link className="tv-btn-lime" href="/install">
            Get the app
          </Link>
          {pdf && (
            <p>
              <a className="photoLink" href={pdf.path} download>
                Download printable target (US Letter)
              </a>
            </p>
          )}
          <h2>Range module</h2>
          <p>{drill.start_position}</p>
          <ol>
            {drill.course_of_fire.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}
