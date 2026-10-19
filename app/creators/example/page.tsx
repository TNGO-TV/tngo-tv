import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The old placeholder path now lands on Creator home. */
export default function CreatorExampleRedirect() {
  redirect("/creators");
}
