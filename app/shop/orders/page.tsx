import { requireCustomerUser } from "../../customer-auth";
import { MerchandiseOrders } from "../merchandise-client";
import { ShopFrame } from "../shop-frame";
import "../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your merchandise orders | TNGO",robots:{index:false,follow:false}};
export default async function OrdersPage(){await requireCustomerUser("/shop/orders");return <ShopFrame><MerchandiseOrders/></ShopFrame>;}
