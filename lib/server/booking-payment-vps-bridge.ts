import {CommerceError} from "../domain/commerce-policy";
import {parseBookingPaymentBridgeRequest,parseBookingPaymentMapping,type BookingPaymentBridgeObservation,type BookingPaymentBridgeSource} from "../domain/booking-payment-bridge";
import {createBookingPaymentBridgeClient} from "./booking-payment-bridge-client";
import {createBookingPaymentReader} from "./odoo-booking-payment-reader";
import {createBookingPaymentTransport} from "./odoo-booking-payment-transport";
import {createOdooAppointmentReader} from "./odoo-appointment-reader";
import {createTngoOdooReadTransport} from "./odoo-native-read-transport";
import {nativeBookingSourceSha256} from "./instructor-bookings";
type Client=ReturnType<typeof createBookingPaymentBridgeClient>;
type Mapping=ReturnType<typeof parseBookingPaymentMapping>;
type Store={transaction<T>(fn:(tx:{read():Promise<unknown>;write(value:unknown):Promise<void>})=>Promise<T>):Promise<T>};
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const stable=(v:unknown)=>JSON.stringify(v);
function assertSource(a:BookingPaymentBridgeSource,b:BookingPaymentBridgeSource){
 if(a.bookingId!==b.bookingId||a.bookingVersion!==b.bookingVersion||a.bookingSourceSha256!==b.bookingSourceSha256
  ||a.expectedFinancialSequence!==b.expectedFinancialSequence)fail("BOOKING_PAYMENT_SOURCE_CHANGED");
}
/** Fixed VPS push/pull implementation. Native key stays in the existing protected callback;
 * Stripe proof stays in the Worker. No listener, arbitrary RPC, schedule or live write is enabled. */
export function createBookingPaymentVpsBridge(options:{
 origin:string;client:Client;mappings:{get(id:string):Promise<Mapping|null>};journal:Store;
 getApiKey:()=>Promise<string>;nativeFetch?:typeof fetch;
}){
 if(typeof window!=="undefined"||!["https://tngo.tv","https://tngotv.com"].includes(options.origin))fail("BOOKING_BRIDGE_CONFIGURATION_INVALID",500);
 const client=options.client;
 return {async run(bookingId:string){
  parseBookingPaymentBridgeRequest({operation:"read",bookingId});
  const outcome=await options.journal.transaction(async tx=>{
   try{
    const saved=await tx.read();
    const state=saved??{schemaVersion:1,origin:options.origin,bookingId,pending:null};
    if(!state||typeof state!=="object"||Array.isArray(state)||Object.keys(state).sort().join(" ")!=="bookingId origin pending schemaVersion")
     fail("BOOKING_BRIDGE_JOURNAL_INVALID",503);
    const journal=state as {schemaVersion:1;origin:string;bookingId:string;pending:BookingPaymentBridgeObservation|null};
    if(journal.schemaVersion!==1||journal.origin!==options.origin||journal.bookingId!==bookingId)fail("BOOKING_BRIDGE_JOURNAL_INVALID",503);
    let envelope=journal.pending;
    const currentMapping=await options.mappings.get(bookingId);if(!currentMapping)fail("BOOKING_PAYMENT_MAPPING_REQUIRED");
    const mapping=parseBookingPaymentMapping(currentMapping);
    if(envelope!==null){
     const parsed=parseBookingPaymentBridgeRequest(envelope);
     if(parsed.operation!=="observe"||parsed.bookingId!==bookingId||stable(parsed.mapping)!==stable(mapping))fail("BOOKING_BRIDGE_JOURNAL_CONFLICT");
    }else{
     const source=await client.read(bookingId);
     if(await nativeBookingSourceSha256(source.source)!==source.bookingSourceSha256||mapping.bookingId!==bookingId
      ||mapping.accountUserId!==source.source.customerAccountUserId||mapping.instructorChannelId!==source.source.instructorChannelId
      ||mapping.nativeEventId!==source.source.nativeEventId)fail("BOOKING_PAYMENT_MAPPING_INVALID");
     const readOptions={getApiKey:options.getApiKey,fetch:options.nativeFetch};
     const bookings=createOdooAppointmentReader({read:createTngoOdooReadTransport(readOptions),mappings:{get:async nativeId=>{
      const fresh=await client.read(bookingId);assertSource(fresh,source);const s=fresh.source;
      if(nativeId!==s.nativeEventId)fail("BOOKING_PAYMENT_MAPPING_INVALID");
      return {schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,eventId:s.nativeEventId,appointmentTypeId:s.nativeTypeId,
       customerPartnerId:s.nativePartnerId,customerAccountUserId:s.customerAccountUserId,instructorChannelId:s.instructorChannelId,
       scheduleBasedOn:s.scheduleBasedOn,assignmentId:s.assignmentId,mappingRevision:s.mappingRevision};
     }}});
     let intentId:string|null=null;const refunds=new Set<string>();
     const stripeRead=async(path:string)=>{
      const match=/^\/v1\/(payment_intents|charges|refunds)\/((?:pi|ch|re)_[A-Za-z0-9]{1,180})$/.exec(path);
      if(!match||match[1]==="payment_intents"&&!match[2].startsWith("pi_")||match[1]==="charges"&&!match[2].startsWith("ch_")
       ||match[1]==="refunds"&&!match[2].startsWith("re_"))fail("BOOKING_PAYMENT_PROOF_UNAVAILABLE",503);
      if(match[1]==="payment_intents"){if(intentId&&intentId!==match[2])fail("BOOKING_PAYMENT_PROOF_UNAVAILABLE",503);intentId=match[2];}
      if(!intentId)fail("BOOKING_PAYMENT_PROOF_UNAVAILABLE",503);
      if(match[1]==="refunds")refunds.add(match[2]);
      const proof=await client.proof({operation:"payment-proof",schemaVersion:1,bookingId,bookingVersion:source.bookingVersion,bookingSourceSha256:source.bookingSourceSha256,
       expectedFinancialSequence:source.expectedFinancialSequence,mapping,providerProofRefs:{paymentIntentId:intentId,refundIds:match[1]==="refunds"?[match[2]]:[]}});
      if(!proof||typeof proof!=="object"||Array.isArray(proof)||Object.keys(proof).sort().join(" ")!=="charge intent refunds")fail("BOOKING_BRIDGE_RESPONSE_INVALID",503);
      const p=proof as {intent:{id:string};charge:{id:string};refunds:{id:string}[]};
      const result=match[1]==="payment_intents"?p.intent:match[1]==="charges"?p.charge:Array.isArray(p.refunds)&&p.refunds.length===1?p.refunds[0]:null;
      if(!result||result.id!==match[2])fail("BOOKING_BRIDGE_RESPONSE_INVALID",503);return result;
     };
     const reader=createBookingPaymentReader({read:createBookingPaymentTransport(readOptions),mappings:{get:id=>options.mappings.get(id)},bookings,stripeRead});
     const result=await reader.get(bookingId,source.source);
     assertSource(await client.read(bookingId),source);
     envelope={operation:"observe",schemaVersion:1,bookingId,bookingVersion:source.bookingVersion,bookingSourceSha256:source.bookingSourceSha256,
      expectedFinancialSequence:source.expectedFinancialSequence,...result,providerProofRefs:result.observation.paidMinor>0&&intentId?{paymentIntentId:intentId,refundIds:[...refunds].sort()}:null};
     parseBookingPaymentBridgeRequest(envelope);
     await tx.write({...journal,pending:envelope});
    }
    const receipt=await client.observe(envelope);
    await tx.write({...journal,pending:null});
    return {value:{ok:true,replayed:receipt.replayed}};
   }catch(error){return {error};}
  });
  if("error"in outcome)throw outcome.error;return outcome.value;
 }};
}
