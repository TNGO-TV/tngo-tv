import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../../lib/server/clerk-configuration";
import { TeachFrame } from "./teach-frame";
import type { Metadata } from "next";
import { Media } from "../_ui/media";
import { TeachSignUpForm } from "./teach-sign-up-form";

export const metadata: Metadata = {
  title: "Teach on TNGO | TNGO Academy",
  alternates: { canonical: "/academy/teach" },
};

export default async function TeachOnTngoPage({
  searchParams,
}: {
  searchParams: Promise<{ application?: string }>;
}) {
  if ((await searchParams).application !== "1")
    return <TeachFrame accountsEnabled={clerkConfiguration(env as ClerkEnvironment).enabled} />;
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
