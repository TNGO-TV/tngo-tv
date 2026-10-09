import {createBookingAppHttp} from "../../../../lib/server/booking-app-http";
export const GET=createBookingAppHttp().instructorBookingsGET;
