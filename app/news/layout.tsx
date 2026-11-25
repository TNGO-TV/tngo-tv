import { EditorialHeader } from "../editorial/public-shell";
import { EditorialTvNavigation } from "../editorial/tv-navigation";
export default function NewsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div id="ed-surface">
      <EditorialHeader />
      {children}
      <EditorialTvNavigation />
    </div>
  );
}
