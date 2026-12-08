import ageDialogUrl from "../../worker/brands-age-dialog.ts?worker&url";
import { AgeGateBoundary } from "../age-gate";
import { TvFocus } from "../watch/tv-focus";
import "./brands.css";
export default function BrandsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div id="brands-root" className="brandsSpace">
      <AgeGateBoundary />
      {/* Native modality protects the first HTML, including while hydration is loading. */}
      <script async src={ageDialogUrl} />
      {children}
      <TvFocus rootId="brands-root" />
    </div>
  );
}
