import type { Metadata } from "next";
import "./academy-broadcast.css";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };

const plans = [
  ["/academy/upcoming/firearms-101", "Firearms 101"],
  ["/academy/upcoming/reloading-beginner", "Reloading \u2013 Beginner"],
  ["/academy/upcoming/get-prs-ready", "Get PRS Ready"],
  ["/academy/upcoming/be-prepared-protecting-your-castle", "Be Prepared: Protecting Your Castle"],
] as const;

export default function AcademyLanding() {
  return (
    <main className="academyBroadcast">
      <div className="academyBroadcastFrame">
        <p>TNGO ACADEMY</p>
        <h1>Know more. Be ready.</h1>
        <p>Practical programmes for ownership, the range, and the home. Records stay in Odoo.</p>
      </div>
      <section>
        <h2>Courses in preparation</h2>
        <ul>{plans.map(([href, title]) => <li key={href}><a href={href}>{title}</a></li>)}</ul>
      </section>
    </main>
  );
}
