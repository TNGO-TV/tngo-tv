import Link from "next/link";
export function IntakeNavigation() {
  return (
    <aside className="intakeRail">
      <Link className="studioBrand" href="/" aria-label="TNGO TV home">
        <img src="/branding/tngo-white.png" alt="TNGO" />
        <span>STUDIO</span>
      </Link>
      <nav className="intakeNav" aria-label="Studio navigation">
        <Link href="/studio">Control room</Link>
        <Link href="/studio/media-review">Media review</Link>
        <Link className="current" href="/studio/intake">
          Media intake
        </Link>
        <Link href="/studio/enquiries">Brand enquiries</Link>
        <Link href="/tv">Television</Link>
      </nav>
      <div className="intakeRailNote">
        <b>OWNER-ASSISTED INTAKE</b>
        <span>Brand access remains closed until official-channel identity is verified.</span>
      </div>
    </aside>
  );
}
