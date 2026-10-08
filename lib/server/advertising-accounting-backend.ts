import { createOdooAdvertisingTransport } from "./odoo-advertising-transport";
import { createOdooAdvertisingReader } from "./odoo-advertising-reader";
import { createAdvertisingAccountingHttp } from "./advertising-accounting-http";
import { createAdvertisingAccountingService } from "./advertising-accounting";
import { retrieveCreatorStripeObject } from "./stripe-creator-subscription";
import { CommerceError } from "../domain/commerce-policy";
type NativeOptions=Parameters<typeof createOdooAdvertisingReader>[0];
/** Trusted backend composition: callers supply the existing protected Odoo credential
 * callback and server-owned sponsor mappings. No credential, job or provider is created. */
export function createTngoAdvertisingAccountingBackend(options:{
 db:D1Database|D1DatabaseSession;getOdooApiKey:()=>Promise<string>;
 sponsorMappings:NativeOptions["sponsorMappings"];nativeFetch?:typeof fetch;stripeRead?:NativeOptions["stripeRead"];
}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const read=createOdooAdvertisingTransport({getApiKey:options.getOdooApiKey,fetch:options.nativeFetch});
 const nativeReader=createOdooAdvertisingReader({read,sponsorMappings:options.sponsorMappings,
  stripeRead:options.stripeRead??retrieveCreatorStripeObject});
 return {service:createAdvertisingAccountingService({db:options.db,nativeReader}),
  http:createAdvertisingAccountingHttp({db:options.db,nativeReader}),
  capabilities:Object.freeze({companyId:1,websiteId:1,mode:"test",nativeWrites:false,automaticDispatch:false,payouts:false})};
}
