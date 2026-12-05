import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCustomerUser } from "../../customer-auth";
import { Media } from "../_ui/media";
import { TeachFrame } from "./teach-frame";
import { APPLICATION_PATH } from "./teach-paths";
import { TeachSignUpForm } from "./teach-sign-up-form";
import { RoutePageFrame } from "../../figma-page-frame";

// Account state and the application query select different responses on this URL.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Teach on TNGO | TNGO Academy",
  alternates: { canonical: "/academy/teach" },
};

/** The approved frame creates the instructor account; the application follows it
 * (?application=1), then onboarding. A signed-in member goes straight to the application. */
export default async function TeachOnTngoPage({
  searchParams,
}: {
  searchParams: Promise<{ application?: string }>;
}) {
  const application = (await searchParams).application === "1";
  if (!application) {
    const user = await getCustomerUser().catch(() => null);
    if (user) redirect(APPLICATION_PATH);
    return <TeachFrame />;
  }
  return (
    <RoutePageFrame route="/academy/teach">
      <main className="taPage" data-academy="teach">
        <div className="taSplit">
          <section className="taHero" aria-labelledby="teach-title">
            <Media />
            <h1 id="teach-title">Teach on TNGO</h1>
          </section>
          <TeachSignUpForm />
        </div>
      </main>
    </RoutePageFrame>
  );
}
