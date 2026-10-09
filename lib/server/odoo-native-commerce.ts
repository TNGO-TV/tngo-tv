import {createInstructorBookingRequests} from "./instructor-booking-requests";
import { CommerceError } from "../domain/commerce-policy";
import { createOdooAppointmentReader } from "./odoo-appointment-reader";
import { createOdooAppointmentAvailability,createOdooPrivateCopyAppointmentAvailability } from "./odoo-appointment-availability";
import { observeInstructorBooking, observeInstructorBookingUsage } from "./instructor-bookings";
import { createNativeCreatorInvoiceReader } from "./odoo-native-invoice-reader";
import { observeNativeCreatorInvoice } from "./odoo-native-invoices";
import {createBookingPaymentReader} from "./odoo-booking-payment-reader";
import {createBookingPaymentTransport} from "./odoo-booking-payment-transport";
import {observeInstructorBookingPayment} from "./instructor-booking-payments";
type Database=D1Database|D1DatabaseSession;
type BookingPaymentOptions=Omit<Parameters<typeof createBookingPaymentReader>[0],"read"|"bookings">&Parameters<typeof createBookingPaymentTransport>[0];
type AppointmentOptions=Parameters<typeof createOdooAppointmentReader>[0];
type InvoiceOptions=Parameters<typeof createNativeCreatorInvoiceReader>[0];
type AvailabilityOptions=Parameters<typeof createOdooAppointmentAvailability>[0];
type UsageReader=Parameters<typeof observeInstructorBookingUsage>[1];
/** Reuses existing scoped readers and durable receipt writers. Trusted server composition only.
 * No default key, provider transport, cron, public RPC, reservation or posting is enabled. */
type NativeCommerceOptions={
 db:Database;bookingRequests?:Omit<Parameters<typeof createInstructorBookingRequests>[0],"db">;bookingPayments?:BookingPaymentOptions;appointments?:AppointmentOptions;availability?:AvailabilityOptions;invoices?:InvoiceOptions;measurements?:UsageReader;
};
export function createTngoNativeCommerceInterface(options:NativeCommerceOptions){return createNativeCommerce(options,false);}
export function createTngoPrivateCopyNativeCommerceInterface(options:NativeCommerceOptions,freshCopy=false){return createNativeCommerce(options,true,freshCopy);}
function createNativeCommerce(options:NativeCommerceOptions,privateCopy:boolean,freshCopy=false){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const requests=options.bookingRequests?createInstructorBookingRequests({...options.bookingRequests,db:options.db}):null;
 const queued=options.bookingRequests?.execution?.kind==="protected_vps";
 const kinds:readonly ("reserve"|"cancel")[]=queued?["reserve","cancel"]:options.bookingRequests?.native?.supportedKinds??[];
 const reservableRequests=kinds.includes("reserve")?requests:null;
 const cancellableRequests=kinds.includes("cancel")?requests:null;
 const appointments=options.appointments?createOdooAppointmentReader(options.appointments):null;
 if(options.bookingPayments&&!appointments)throw new CommerceError("BOOKING_PAYMENT_APPOINTMENT_READER_REQUIRED",500);
 const payments=options.bookingPayments&&appointments?createBookingPaymentReader({...options.bookingPayments,
  read:createBookingPaymentTransport(options.bookingPayments),bookings:appointments}):null;
 const invoices=options.invoices?createNativeCreatorInvoiceReader(options.invoices):null;
 const availability=options.availability?(privateCopy?createOdooPrivateCopyAppointmentAvailability:createOdooAppointmentAvailability)(options.availability,freshCopy):null;
 return {
  capabilities:Object.freeze({companyId:1,websiteId:1,mode:"test",nativeInvoicePosting:"not_enabled",
   bookingPaymentObservation:payments?"configured":"not_configured",bookingObservation:appointments?"configured":"not_configured",bookingAvailability:availability?"configured":"not_configured",invoiceObservation:invoices?"configured":"not_configured",
   providerMeasurements:options.measurements?"configured":"not_configured",reservation:"native_atomic_contract_unverified",
   bookingRequests:reservableRequests||cancellableRequests?"configured":"not_configured",bookingReservations:reservableRequests?"configured":"not_configured",bookingCancellations:cancellableRequests?"configured":"not_configured",remoteCancellation:cancellableRequests?"configured":"not_enabled",dataTariff:null}),
  bookings:{
   async readiness(accountUserId:string,instructorChannelId:string){
    const ready=options.bookingRequests?.mappings.readiness?await options.bookingRequests.mappings.readiness(accountUserId,instructorChannelId):{reserve:true,cancel:true};
    return {reserve:!!reservableRequests&&ready.reserve===true,cancel:!!cancellableRequests&&ready.cancel===true};
   },
   requests:{
    async reserve(user:Parameters<ReturnType<typeof createInstructorBookingRequests>["prepareReservation"]>[0],input:unknown){
     if(!reservableRequests)throw new CommerceError("BOOKING_REQUESTS_UNAVAILABLE",503);
     const operation=await reservableRequests.prepareReservation(user,input);
     return reservableRequests.advance(user,operation.id,(input as {accountScope:string}).accountScope);
    },
    async cancel(user:Parameters<ReturnType<typeof createInstructorBookingRequests>["prepareCancellation"]>[0],input:unknown){
     if(!cancellableRequests)throw new CommerceError("BOOKING_REQUESTS_UNAVAILABLE",503);
     const operation=await cancellableRequests.prepareCancellation(user,input);
     return cancellableRequests.advance(user,operation.id,(input as {accountScope:string}).accountScope);
    },
    get(user:Parameters<ReturnType<typeof createInstructorBookingRequests>["get"]>[0],id:string,scope:string){
     if(!requests)throw new CommerceError("BOOKING_REQUESTS_UNAVAILABLE",503);
     return requests.get(user,id,scope);
    },
    async reconcile(user:Parameters<ReturnType<typeof createInstructorBookingRequests>["advance"]>[0],id:string,scope:string){
     if(!requests)throw new CommerceError("BOOKING_REQUESTS_UNAVAILABLE",503);
     const operation=await requests.get(user,id,scope);
     const executor=operation.kind==="reserve"?reservableRequests:cancellableRequests;
     if(!executor)throw new CommerceError("BOOKING_REQUESTS_UNAVAILABLE",503);
     return executor.advance(user,id,scope);
    },
   },
   observePayment(bookingId:string){if(!payments)throw new CommerceError("BOOKING_PAYMENT_READER_UNAVAILABLE",503);
    return observeInstructorBookingPayment(options.db,payments,bookingId);},
   availability(accountUserId:string,input:unknown){if(!availability)throw new CommerceError("APPOINTMENT_AVAILABILITY_UNAVAILABLE",503);
    return availability.get(accountUserId,input);},
   observe(nativeEventId:number){if(!appointments)throw new CommerceError("NATIVE_BOOKING_READER_UNAVAILABLE",503);
    return observeInstructorBooking(options.db,appointments,nativeEventId);},
   observeUsage(measurementId:string){if(!options.measurements)throw new CommerceError("BOOKING_MEASUREMENT_READER_UNAVAILABLE",503);
    return observeInstructorBookingUsage(options.db,options.measurements,measurementId);},
  },
  invoices:{
   observe(invoiceId:string){if(!invoices)throw new CommerceError("NATIVE_INVOICE_READER_UNAVAILABLE",503);
    return observeNativeCreatorInvoice(options.db,invoices,invoiceId);},
  },
 };
}
