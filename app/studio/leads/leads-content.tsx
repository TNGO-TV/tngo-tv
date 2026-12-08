import type { ReactNode } from "react";

/** Studio's shared shell supplies navigation; this draws the leads page inside it. */
export function LeadsContent({ children }: { children: ReactNode }) {
  return (
    <main className="studioLeads">
      <p className="studioLeadsEyebrow">TNGO Studio</p>
      <h1>Academy leads</h1>
      <section aria-labelledby="leads-heading">
        <h2 id="leads-heading">Leads</h2>
        <div>{children}</div>
      </section>
    </main>
  );
}
