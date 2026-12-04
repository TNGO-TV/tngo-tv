import MemberDestination from "../figma-layouts/member-destination";
// Watch styles load from this server layout so the client error boundary does not
// create a CSS-only client chunk (its empty JS file was preloaded and returned 404).
import "./watch.css";

export default function WatchLayout({ children }: { children: React.ReactNode }) {
  return <MemberDestination>{children}</MemberDestination>;
}
