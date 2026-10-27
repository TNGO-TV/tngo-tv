import {notFound} from 'next/navigation';
import {odooEnabled} from '../../../lib/server/odoo-enabled';
import { requireCustomerUser } from "../../customer-auth";
import { SiteHeader } from "../../site-header";
import BookingPanel from "../../account/bookings/booking-panel";
import "../../account/billing/billing.css";
export const dynamic="force-dynamic";
export const metadata={title:"Instructor bookings | TNGO",robots:{index:false,follow:false}};
export default async function InstructorBookingsPage(){
 if(!odooEnabled())notFound();
 await requireCustomerUser("/course-studio/bookings");
 return <><SiteHeader/><main className="customerBilling"><a href="/course-studio">← Course Studio</a><h1>Instructor bookings</h1><BookingPanel instructor/></main></>;
}
