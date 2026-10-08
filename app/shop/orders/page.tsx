import { SiteHeader } from "../../site-header";
import { MerchandiseOrders } from "../merchandise-client";
import "../shop.css";
export const metadata={title:"Your merchandise orders | TNGO",robots:{index:false,follow:false}};
export default function OrdersPage(){return <><SiteHeader/><MerchandiseOrders/></>;}
