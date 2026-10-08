import { requireCustomerUser } from "../../customer-auth";
import { SiteHeader } from "../../site-header";
import { MerchandiseCart } from "../merchandise-client";
import "../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Your cart | TNGO",robots:{index:false,follow:false}};
export default async function CartPage(){await requireCustomerUser("/shop/cart");return <><SiteHeader/><MerchandiseCart/></>;}
