import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The brand directory lives at /brands. Keep this path as an alias. */
export default function ManufacturersDirectoryRedirect() {
  redirect("/brands");
}
