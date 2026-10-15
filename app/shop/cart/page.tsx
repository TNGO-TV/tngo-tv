import { requireCustomerUser } from "../../customer-auth";
import { MerchandiseCart } from "../merchandise-client";
import { ShopFrame } from "../shop-frame";
import "../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your cart | TNGO",robots:{index:false,follow:false}};
export default async function CartPage(){await requireCustomerUser("/shop/cart");return <ShopFrame><MerchandiseCart/></ShopFrame>;}
