import { SiteHeader } from "../../site-header";
import { MerchandiseCart } from "../merchandise-client";
import "../shop.css";
export const metadata={title:"Your cart | TNGO",robots:{index:false,follow:false}};
export default function CartPage(){return <><SiteHeader/><MerchandiseCart/></>;}
