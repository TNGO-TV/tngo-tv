import {FRESH_BOOKING_COPY} from "./odoo-booking-fresh-copy-profile";
import {CommerceError} from "../domain/commerce-policy";
import {parseBookingOperationRequest,type BookingOperationRequest} from "../domain/booking-operations";
import {bookingMappingCanonical} from "../domain/booking-mappings";
import {withCustomerContext,type CustomerContext} from "./customer-context";
import {createBookingAppHttp} from "./booking-app-http";
import {createOdooBookingIsolatedJson2,createOdooBookingFreshIsolatedJson2,type IsolatedBookingJson2Options} from "./odoo-booking-isolated-json2";
import {createOdooBookingIsolatedSession} from "./odoo-booking-isolated-session";
import {createInstructorBookingMappings,createPrivateCopyInstructorBookingMappings} from "./instructor-booking-mappings";
import {createOdooAppointmentAvailability,createOdooPrivateCopyAppointmentAvailability} from "./odoo-appointment-availability";
import {createOdooAppointmentReader} from "./odoo-appointment-reader";
import {createOdooOnlineBookingReservation,createOdooPrivateCopyBookingReservation} from "./odoo-online-booking-reservation";
import {createOdooOnlineBookingCancellation,createOdooPrivateCopyBookingCancellation} from "./odoo-online-booking-cancellation";
import {createTngoNativeCommerceInterface,createTngoPrivateCopyNativeCommerceInterface} from "./odoo-native-commerce";
import type {NativeBookingExecutor} from "./instructor-booking-operations";
export const ISOLATED_BOOKING_DATABASE_UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd";
type SessionOptions=Parameters<typeof createOdooBookingIsolatedSession>[0];
export type IsolatedBookingAppOptions=((SessionOptions&{transportKind?:"session"})|(IsolatedBookingJson2Options&{transportKind:"json2"}))&{
 appOrigin:string;db:D1Database|D1DatabaseSession;
 /** Implemented by existing authenticated executor and storage binding. Never
  * derive either identity from browser input or a caller-supplied label. */
 assertEnvironment:()=>Promise<{nativeDatabaseUuid:string;applicationDatabaseUuid:string}>;
 /** Existing application session verification; never a test-user/header fallback. */
 authenticate:(request:Request)=>Promise<CustomerContext>;
};
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
function fail(code="ISOLATED_BOOKING_NOT_CONFIGURED",status=503):never{throw new CommerceError(code,status);}
/** Explicitly mountable isolated application caller. Production route defaults,
 * credential loaders and global runtimes are never replaced. No listener starts. */
export function createIsolatedBookingApp(options:IsolatedBookingAppOptions){return createBookingApp(options,false); }
export function createFreshIsolatedBookingApp(options:IsolatedBookingAppOptions){return createBookingApp(options,true); }
function createBookingApp(options:IsolatedBookingAppOptions,freshCopy:boolean){
 const databaseUuid=freshCopy?FRESH_BOOKING_COPY.uuid:ISOLATED_BOOKING_DATABASE_UUID;
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||Object.keys(options).some(k=>!["binding","sessionPost","transportKind","getApiKey","fetch","assertDatabaseIdentity","availabilityAction","eventSnapshotAction","assertScope","recordExchange","reservation","cancellation","timeoutMs","now","appOrigin","db","assertEnvironment","authenticate"].includes(k))
  ||typeof options.appOrigin!=="string"||typeof options.authenticate!=="function"||typeof options.assertEnvironment!=="function"
  ||typeof options.db?.prepare!=="function"||typeof options.db?.batch!=="function"
  ||options.binding?.databaseIdentity!==databaseUuid||freshCopy&&options.transportKind!=="json2"||!options.reservation||!options.cancellation
  ||options.transportKind==="json2"&&!options.eventSnapshotAction)fail();
 let origin:URL;try{origin=new URL(options.appOrigin);}catch{fail();}
 if(origin.origin!==options.appOrigin||origin.username||origin.password||origin.search||origin.hash
  ||["tngo.tv","www.tngo.tv","tngotv.com","www.tngotv.com","tngo-tv.odoo.com","tngo-tv-qa-20261008.odoo.com","tngo-tv-test-12102026.odoo.com"].includes(origin.hostname)
  ||origin.protocol!=="https:"&&!(origin.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(origin.hostname)))fail();
 const {db,appOrigin,authenticate,assertEnvironment,assertScope}=options;
 const now=options.now??Date.now,binding=Object.freeze(structuredClone(options.binding));
 const availabilityAction=options.transportKind==="json2"&&options.availabilityAction?Object.freeze(structuredClone(options.availabilityAction)):undefined;
 const eventSnapshotAction=options.transportKind==="json2"&&options.eventSnapshotAction?Object.freeze(structuredClone(options.eventSnapshotAction)):undefined;
 const reservation=Object.freeze(structuredClone(options.reservation)),cancellation=Object.freeze(structuredClone(options.cancellation));
 // Validate the complete closed transport configuration now, without a call.
 function createTransport(scope:typeof assertScope){
  if(options.transportKind==="json2")return (freshCopy?createOdooBookingFreshIsolatedJson2:createOdooBookingIsolatedJson2)({binding,getApiKey:options.getApiKey,fetch:options.fetch,availabilityAction,eventSnapshotAction,assertDatabaseIdentity:options.assertDatabaseIdentity,assertScope:scope,recordExchange:options.recordExchange,reservation,cancellation,timeoutMs:options.timeoutMs,now});
  return createOdooBookingIsolatedSession({binding,sessionPost:options.sessionPost,assertScope:scope,recordExchange:options.recordExchange,reservation,cancellation,timeoutMs:options.timeoutMs,now});
 }
 createTransport(assertScope);
 async function environment(){
  const stamp=now();if(!Number.isSafeInteger(stamp)||stamp<=0||stamp>=Date.parse(binding.validUntil))fail("APPOINTMENT_COPY_ACCESS_EXPIRED");
  const proof=await assertEnvironment();
  if(!proof||Object.keys(proof).sort().join(" ")!=="applicationDatabaseUuid nativeDatabaseUuid"
   ||proof.nativeDatabaseUuid!==databaseUuid||proof.applicationDatabaseUuid!==databaseUuid)
   fail("ISOLATED_BOOKING_ENVIRONMENT_CHANGED",409);
 }
 return Object.freeze({binding,async handle(request:Request):Promise<Response>{
  try{
   const url=new URL(request.url);
   if(url.origin!==appOrigin)fail("ORIGIN_FORBIDDEN",403);
   const availability=/^\/api\/account\/instructors\/([a-z0-9]+(?:-[a-z0-9]+)*)\/availability$/.exec(url.pathname);
   const operations=url.pathname==="/api/account/bookings/operations",bookings=url.pathname==="/api/account/bookings",instructor=url.pathname==="/api/academy-studio/bookings";
   if(!availability&&!operations&&!bookings&&!instructor)fail("NOT_FOUND",404);
   if(!((availability||operations)&&request.method==="POST"||bookings&&["GET","POST"].includes(request.method)||instructor&&request.method==="GET"))fail("METHOD_NOT_ALLOWED",405);
   const context=structuredClone(await authenticate(request));
   if(!context?.user||context.clerkSessionPresent!==true||context.user.provider!=="clerk"
    ||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(context.user.accountUserId)||typeof context.user.email!=="string")fail("ACCOUNT_REQUIRED",401);
   const identity=bookingMappingCanonical(context);
   async function current(){
    await environment();
    if(bookingMappingCanonical(await authenticate(request))!==identity)fail("ACCOUNT_CHANGED",401);
    if(now()>=Date.parse(binding.validUntil))fail("APPOINTMENT_COPY_ACCESS_EXPIRED");
   }
   await current();
   return await withCustomerContext(context,async()=>{
    // Keep every local read/transaction on the attested storage binding, including
    // journal recovery after a native call has lost its acknowledgement.
    const statements=new WeakMap<D1PreparedStatement,D1PreparedStatement>();
    function statement(value:D1PreparedStatement):D1PreparedStatement{
     const wrapped=new Proxy(value,{get(target,key){
      if(key==="bind")return (...args:unknown[])=>statement(target.bind(...args));
      if(["first","all","raw","run"].includes(String(key)))return async(...args:unknown[])=>{
       await current();const result=await Reflect.apply(Reflect.get(target,key),target,args);await current();return result;
      };
      return Reflect.get(target,key);
     }});statements.set(wrapped,value);return wrapped;
    }
    const scopedDb=new Proxy(db,{get(target,key){
     if(key==="prepare")return (sql:string)=>statement(target.prepare(sql));
     if(key==="batch")return async(values:D1PreparedStatement[])=>{
      await current();const original=values.map(value=>{const saved=statements.get(value);if(!saved)fail();return saved;});
      const result=await target.batch(original);await current();return result;
     };
     // No alternate session, raw exec or export path is exposed by this caller.
     return undefined;
    }});
    const store=(options.transportKind==="json2"?createPrivateCopyInstructorBookingMappings:createInstructorBookingMappings)({db:scopedDb,now},freshCopy);
    const transport=createTransport(async(b,call)=>{await current();await assertScope(b,call);await current();});
    const mappings={
     async get(account:string,channel:string){await current();const value=await store.get(account,channel);await current();return value;},
     async readiness(account:string,channel:string){await current();const value=await store.readiness(account,channel);await current();return value;},
    };
    async function authority(request:BookingOperationRequest){
     const mapping=await mappings.get(request.accountUserId,request.mapping.instructorChannelId);
     if(!mapping||bookingMappingCanonical(mapping)!==bookingMappingCanonical(request.mapping)
      ||!(await mappings.readiness(request.accountUserId,request.mapping.instructorChannelId))[request.kind])fail("BOOKING_AUTHORITY_CHANGED",409);
    }
    const source=(request:BookingOperationRequest,eventId:number)=>createOdooAppointmentReader({read:transport.read,now,mappings:{get:async id=>{
     if(id!==eventId)fail("NATIVE_BOOKING_SCOPE_CHANGED",409);await authority(request);return {...request.mapping,eventId};
    }}}).get(eventId);
    async function dispatch(method:"lookup"|"execute",input:BookingOperationRequest,sha:string){
     const request=parseBookingOperationRequest(input);await authority(request);
     const executor=request.kind==="reserve"
      ?(options.transportKind==="json2"?createOdooPrivateCopyBookingReservation:createOdooOnlineBookingReservation)({rpc:transport.rpc,descriptor:reservation,mappings,source},freshCopy)
      :(options.transportKind==="json2"?createOdooPrivateCopyBookingCancellation:createOdooOnlineBookingCancellation)({rpc:transport.rpc,descriptor:cancellation,source:{get:id=>source(request,id)}},freshCopy);
     const result=await executor[method](request,sha);await authority(request);return result;
    }
    async function execute(request:BookingOperationRequest,sha:string){const value=await dispatch("execute",request,sha);if(!value)fail("NATIVE_BOOKING_RECEIPT_MISSING");return value;}
    const executor:NativeBookingExecutor={supportedKinds:["reserve","cancel"],lookup:(request,sha)=>dispatch("lookup",request,sha),execute,recoverClaimed:execute};
    const availabilityOptions={read:transport.read,availability:transport.availability,mappings,now};
    const native=(options.transportKind==="json2"?createTngoPrivateCopyNativeCommerceInterface:createTngoNativeCommerceInterface)({db:scopedDb,availability:availabilityOptions,bookingRequests:{read:transport.read,
     availability:(options.transportKind==="json2"?createOdooPrivateCopyAppointmentAvailability:createOdooAppointmentAvailability)(availabilityOptions,freshCopy),mappings,native:executor,now}},freshCopy);
    const http=createBookingAppHttp(async()=>{await current();return {db:scopedDb,native,now};});
    const response=availability?await http.availabilityPOST(request,{params:Promise.resolve({slug:availability[1]})})
     :operations?await http.operationsPOST(request):instructor?await http.instructorBookingsGET(request):request.method==="GET"?await http.bookingsGET(request):await http.bookingsPOST(request);
    await current();return response;
   });
  }catch(error){return Response.json({code:error instanceof CommerceError?error.code:"ISOLATED_BOOKING_UNAVAILABLE"},
   {status:error instanceof CommerceError?error.status:503,headers});}
 }});
}
