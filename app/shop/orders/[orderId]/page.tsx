import { requireCustomerUser } from "../../../customer-auth";
import { MerchandiseOrder } from "../../merchandise-client";
import { ShopFrame } from "../../shop-frame";
import "../../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your merchandise order | TNGO",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function OrderPage({params}:{params:Promise<{orderId:string}>}){const {orderId}=await params;await requireCustomerUser("/shop/orders/"+encodeURIComponent(orderId));return <ShopFrame><MerchandiseOrder orderId={orderId}/></ShopFrame>;}
