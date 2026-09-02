import Link from "next/link";

export const metadata = {
  title: "Direct Stream Schema | TNGO TV",
  robots: { index: false, follow: false },
};

export default function DirectStreamSchemaPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#080b09",
        color: "#f7f7f2",
        padding: 24,
      }}
    >
      <section
        style={{
          width: "min(620px, 100%)",
          border: "1px solid #303a32",
          background: "#101511",
          padding: "clamp(28px, 6vw, 52px)",
        }}
      >
        <p style={{ color: "#e9282e", fontSize: 11, fontWeight: 900, letterSpacing: ".14em" }}>
          OWNER OPERATIONS · RECORDED MIGRATION 0021
        </p>
        <h1 style={{ fontSize: "clamp(32px, 7vw, 58px)", lineHeight: 0.95, textTransform: "uppercase" }}>
          Direct Stream schema
        </h1>
        <p style={{ color: "#a5afa7", lineHeight: 1.65 }}>
          This owner-only operation verifies and, only when required, applies the fixed idempotent schema for direct
          Cloudflare Stream uploads. It cannot run arbitrary SQL, publish media or syndicate content.
        </p>
        <form method="post" action="/api/studio/schema/direct-stream">
          <button
            type="submit"
            style={{
              minHeight: 48,
              marginTop: 20,
              border: 0,
              background: "#e9282e",
              color: "white",
              padding: "0 22px",
              fontWeight: 900,
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            Verify and apply migration 0021
          </button>
        </form>
        <Link href="/studio" style={{ display: "inline-block", marginTop: 24, color: "#aab6ad" }}>
          Return to operations room
        </Link>
      </section>
    </main>
  );
}
