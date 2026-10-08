import { requireCustomerUser } from "../../customer-auth";
import { SiteHeader } from "../../site-header";
import { MerchandiseOrders } from "../merchandise-client";
import "../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your merchandise orders | TNGO",robots:{index:false,follow:false}};
export default async function OrdersPage(){await requireCustomerUser("/shop/orders");return <><SiteHeader/><MerchandiseOrders/></>;}
