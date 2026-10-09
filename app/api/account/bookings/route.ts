import {createBookingAppHttp} from "../../../../lib/server/booking-app-http";
const handlers=createBookingAppHttp();
export const GET=handlers.bookingsGET;
export const POST=handlers.bookingsPOST;
