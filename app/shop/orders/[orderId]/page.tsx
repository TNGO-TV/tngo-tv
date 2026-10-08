import { requireCustomerUser } from "../../../customer-auth";
import { SiteHeader } from "../../../site-header";
import { MerchandiseOrder } from "../../merchandise-client";
import "../../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your merchandise order | TNGO",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function OrderPage({params}:{params:Promise<{orderId:string}>}){const {orderId}=await params;await requireCustomerUser("/shop/orders/"+encodeURIComponent(orderId));return <><SiteHeader/><MerchandiseOrder orderId={orderId}/></>;}
