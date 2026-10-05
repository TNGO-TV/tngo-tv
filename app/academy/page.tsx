import type { Metadata } from "next";
import "./academy-screen.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "Knowledge on TNGO, presented as television. Not a course catalogue.",
  alternates: { canonical: "/academy" },
};

export default function AcademyPage() {
  return (
    <main className="tngoScreen">
      <section className="tngoScreenFrame" aria-label="Academy on TNGO">
        <p className="tngoScreenKicker">TNGO</p>
        <h1>Academy</h1>
        <p className="tngoScreenLine">Knowledge, on the same screen as the films.</p>
        <p className="tngoScreenQuiet">Programmes will be placed here when they are ready. Nothing is listed yet.</p>
      </section>
    </main>
  );
}
