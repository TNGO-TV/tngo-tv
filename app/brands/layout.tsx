import { AgeGateBoundary } from "../age-gate";
import { TvFocus } from "../watch/tv-focus";
import { BrandsNavigation } from "./brands-navigation";
import "./brands.css";
export default function BrandsLayout({children}:Readonly<{children:React.ReactNode}>){
  return <div id="brands-root" className="brandsSpace">
    <link rel="preconnect" href="https://stream.mux.com" crossOrigin="anonymous"/>
    {[400,700,800].map(weight=><link key={weight} rel="preload" as="font" href={`/fonts/PlusJakartaSans-Brands-${weight}-Latin.woff2`} type="font/woff2" crossOrigin="anonymous"/> )}
    <AgeGateBoundary/>
    {/* Upgrade the server-rendered gate before hydration; avoid repainting its heading after JS loads. */}
    <script dangerouslySetInnerHTML={{__html:"(()=>{const d=document.querySelector('#brands-root dialog.age');if(d instanceof HTMLDialogElement&&!d.matches(':modal')){d.close();d.showModal();}})();"}}/>
    <BrandsNavigation/>{children}<TvFocus rootId="brands-root"/>
  </div>;
}
