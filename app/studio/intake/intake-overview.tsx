export function IntakeOverview({ brands = [] }: { brands?: string[] }) {
  const kicker =
    brands.length > 0
      ? brands.map((name) => name.toUpperCase()).join(" · ")
      : "OFFICIAL BRAND CHANNELS · OWNED ARCHIVE";
  return (
    <section className="intakeLead">
      <div>
        <p className="intakeKicker">{kicker}</p>
        <h2>
          Original files in.
          <br />
          Owned archive first.
        </h2>
      </div>
      <div className="intakePrinciples">
        <article>
          <b>01</b>
          <span>Original MP4, MOV, M4V, WebM or MKV masters—never social-media downloads.</span>
        </article>
        <article>
          <b>02</b>
          <span>
            Uploads resume in 8 MiB verified parts and remain private inside TNGO&apos;s R2 archive.
          </span>
        </article>
        <article>
          <b>03</b>
          <span>Upload, processing and publication are separate approval tracks.</span>
        </article>
      </div>
    </section>
  );
}
