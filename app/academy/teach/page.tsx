import type { Metadata } from "next";
import { Media } from "../_ui/media";
import { TeachSignUpForm } from "./teach-sign-up-form";

export const metadata: Metadata = {
  title: "Teach on TNGO | TNGO Academy",
  alternates: { canonical: "/academy/teach" },
};

export default function TeachOnTngoPage() {
  return (
    <main className="taPage" data-academy="teach">
      <div className="taSplit">
        <section className="taHero" aria-labelledby="teach-title">
          <Media />
          <h1 id="teach-title">Teach on TNGO</h1>
        </section>
        <TeachSignUpForm />
      </div>
    </main>
  );
}
