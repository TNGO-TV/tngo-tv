import {notFound} from 'next/navigation';
import {odooEnabled} from '../../../lib/server/odoo-enabled';
import { requireCustomerUser } from "../../customer-auth";
import { SiteHeader } from "../../site-header";
import BookingPanel from "./booking-panel";
import "../billing/billing.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your bookings | TNGO",robots:{index:false,follow:false}};
export default async function BookingsPage(){
 if(!odooEnabled())notFound();
 await requireCustomerUser("/account/bookings");
 return <><SiteHeader/><main className="customerBilling"><a href="/account">← Your account</a><h1>Your bookings</h1><BookingPanel/></main></>;
}
