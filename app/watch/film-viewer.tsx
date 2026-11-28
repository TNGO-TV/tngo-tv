"use client";

import { createContext, type ReactNode } from "react";

export const FilmViewer = createContext(false);

export function FilmViewerProvider({
  signedIn,
  children,
}: {
  signedIn: boolean;
  children: ReactNode;
}) {
  return <FilmViewer.Provider value={signedIn}>{children}</FilmViewer.Provider>;
}
