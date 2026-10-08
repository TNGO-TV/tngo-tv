import { notFound } from "next/navigation";
import { SiteHeader } from "../../site-header";
import { CommerceError } from "../../../lib/domain/commerce-policy";
import { readMerchandiseStorefront, publicMerchandiseStorefront } from "../../../lib/server/merchandise-catalog";
import { MerchandiseStore } from "../merchandise-client";
import "../shop.css";
export const dynamic="force-dynamic";
export const metadata={title:"Merchandise | TNGO"};
export default async function StorePage({params}:{params:Promise<{storefront:string[]}>}){
 const {storefront}=await params;
 if(!(storefront.length===1&&storefront[0]==="books")&&!(storefront.length===2&&["creator","instructor"].includes(storefront[0])))notFound();
 let store;
 try{
  store=publicMerchandiseStorefront(await readMerchandiseStorefront(storefront.join(":")));
 }catch(error){if(error instanceof CommerceError&&error.status===404)notFound();throw error;}
 return <><SiteHeader/><MerchandiseStore store={store}/></>;
}
