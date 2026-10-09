import { AdvertisingAccountingPanel } from "../../advertising-accounting-panel";
import { SponsorBillingPanel } from "../../sponsor-billing-panel";
export const metadata={title:"Your advertising | TNGo",robots:{index:false,follow:false}};
export default function AdvertisingAccountPage(){return <><AdvertisingAccountingPanel/><SponsorBillingPanel/></>;}
