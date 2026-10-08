import { CommerceError } from "../domain/commerce-policy";
import { createOdooAppointmentReader } from "./odoo-appointment-reader";
import { createOdooAppointmentAvailability } from "./odoo-appointment-availability";
import { observeInstructorBooking, observeInstructorBookingUsage } from "./instructor-bookings";
import { createNativeCreatorInvoiceReader } from "./odoo-native-invoice-reader";
import { observeNativeCreatorInvoice } from "./odoo-native-invoices";
type Database=D1Database|D1DatabaseSession;
type AppointmentOptions=Parameters<typeof createOdooAppointmentReader>[0];
type InvoiceOptions=Parameters<typeof createNativeCreatorInvoiceReader>[0];
type AvailabilityOptions=Parameters<typeof createOdooAppointmentAvailability>[0];
type UsageReader=Parameters<typeof observeInstructorBookingUsage>[1];
/** Reuses existing scoped readers and durable receipt writers. Trusted server composition only.
 * No default key, provider transport, cron, public RPC, reservation or posting is enabled. */
export function createTngoNativeCommerceInterface(options:{
 db:Database;appointments?:AppointmentOptions;availability?:AvailabilityOptions;invoices?:InvoiceOptions;measurements?:UsageReader;
}){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const appointments=options.appointments?createOdooAppointmentReader(options.appointments):null;
 const invoices=options.invoices?createNativeCreatorInvoiceReader(options.invoices):null;
 const availability=options.availability?createOdooAppointmentAvailability(options.availability):null;
 return {
  capabilities:Object.freeze({companyId:1,websiteId:1,mode:"test",nativeInvoicePosting:"not_enabled",
   bookingObservation:appointments?"configured":"not_configured",bookingAvailability:availability?"configured":"not_configured",invoiceObservation:invoices?"configured":"not_configured",
   providerMeasurements:options.measurements?"configured":"not_configured",reservation:"native_atomic_contract_unverified",
   remoteCancellation:"not_enabled",dataTariff:null}),
  bookings:{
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
