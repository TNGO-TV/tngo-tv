// Shared Studio styles load from a server layout so these client pages do not create
// a CSS-only client chunk (its empty JS file was preloaded and returned 404).
import "../processing/processing.css";

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
