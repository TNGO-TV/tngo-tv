import { AdvertisingAccountingPanel } from "../../../advertising-accounting-panel";
import { SponsorBillingPanel } from "../../../sponsor-billing-panel";
export const metadata={title:"Advertising accounting | TNGo",robots:{index:false,follow:false}};
export default function AdvertisingAccountingPage(){return <><AdvertisingAccountingPanel owner/><SponsorBillingPanel owner/></>;}
