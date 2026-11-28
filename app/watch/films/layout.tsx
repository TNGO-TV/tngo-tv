import type { ReactNode } from "react";
import { getCustomerUser } from "../../customer-auth";
import { FilmViewerProvider } from "../film-viewer";

export default async function FilmsLayout({ children }: { children: ReactNode }) {
  return (
    <FilmViewerProvider signedIn={Boolean(await getCustomerUser())}>{children}</FilmViewerProvider>
  );
}
