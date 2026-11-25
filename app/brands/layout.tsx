import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import { AccountNavigation } from "../account/account-panel";
import { AgeGateBoundary } from "../age-gate";
import { TvFocus } from "../watch/tv-focus";
import { BrandsNavigation } from "./brands-navigation";
import "./brands.css";
export default function BrandsLayout({children}:Readonly<{children:React.ReactNode}>){
  return <div id="brands-root" className="brandsSpace">
    <AgeGateBoundary/>
    {/* Native modality protects the first HTML, including while hydration is loading. */}
    <script dangerouslySetInnerHTML={{__html:`{
      const gate = document.querySelector('#brands-root dialog.age');
      if (gate instanceof HTMLDialogElement && !gate.matches(':modal')) {
        gate.addEventListener('cancel', event => event.preventDefault());
        gate.close();
        gate.showModal();
      }
    }`}}/>
    <BrandsNavigation accountNavigation={clerkConfiguration(env as ClerkEnvironment).enabled ? <AccountNavigation/> : undefined}/>{children}<TvFocus rootId="brands-root"/>
  </div>;
}
