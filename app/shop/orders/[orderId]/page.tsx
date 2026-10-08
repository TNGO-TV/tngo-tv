import { SiteHeader } from "../../../site-header";
import { MerchandiseOrder } from "../../merchandise-client";
import "../../shop.css";
export const metadata={title:"Your merchandise order | TNGO",robots:{index:false,follow:false}};
export default async function OrderPage({params}:{params:Promise<{orderId:string}>}){return <><SiteHeader/><MerchandiseOrder orderId={(await params).orderId}/></>;}
