import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { CommerceError } from "../domain/commerce-policy";
import { validStorefront, type CartLine, type MerchandiseLine } from "../domain/merchandise";
import { getOdooBookCatalog, getOdooMerchandiseCatalog } from "./odoo-business-catalog";
import { getPublishedCreatorProfile } from "./creator-public-profiles";
import { getPublishedInstructorProfile } from "./instructor-public-profiles";
export async function readMerchandiseStorefront(storefront:string) {
 if(!validStorefront(storefront))throw new CommerceError("STOREFRONT_NOT_FOUND",404);
 let channelId:string|null=null,title="Books";
 if(storefront!=="books"){
  const [kind,slug]=storefront.split(":");
  const profile=kind==="creator"?await getPublishedCreatorProfile(slug):await getPublishedInstructorProfile(slug);
  if(!profile)throw new CommerceError("STOREFRONT_NOT_FOUND",404);
  const channel=await getD1().prepare("SELECT id,name FROM channels WHERE organization_id='org_tngo' AND slug=? AND channel_type=? AND verification_status='verified' AND publishing_status='active'").bind(slug,kind).first<{id:string;name:string}>();
  if(!channel)throw new CommerceError("STOREFRONT_NOT_FOUND",404);
  channelId=channel.id;title=channel.name;
 }
 const catalog=channelId?await getOdooMerchandiseCatalog(env.BUCKET,channelId):await getOdooBookCatalog(env.BUCKET);
 const expectedKind=storefront.startsWith("creator:")?"creator_merchandise":storefront.startsWith("instructor:")?"instructor_merchandise":null;
 const products=catalog.items.filter(row=>row.status==="ready"&&row.product&&(!expectedKind||row.product.kind===expectedKind)).map(row=>{
  const product=row.product!;
  if(product.price.status!=="available")throw new CommerceError("PRODUCT_PRICE_UNAVAILABLE",409);
  return {storefront,storefrontKey:row.storefrontKey,productId:product.productId,channelId,title:product.title,kind:product.kind,
   revision:product.sourceRevision,unitPriceMinor:product.price.amountMinor,currency:"USD" as const,quantity:1};
 });
 return {storefront,title,status:catalog.status,sequence:catalog.sequence,products};
}
export function publicMerchandiseStorefront(value:Awaited<ReturnType<typeof readMerchandiseStorefront>>) {
 return {storefront:value.storefront,title:value.title,status:value.status,products:value.products.map(item=>({
  storefrontKey:item.storefrontKey,title:item.title,kind:item.kind,unitPriceMinor:item.unitPriceMinor,currency:item.currency,
 })),checkout:"not_configured" as const,inventoryAuthority:"odoo" as const};
}
export async function resolveMerchandiseLines(lines:CartLine[]):Promise<MerchandiseLine[]> {
 const stores=new Map<string,Awaited<ReturnType<typeof readMerchandiseStorefront>>>();
 for(const key of new Set(lines.map(line=>line.storefront)))stores.set(key,await readMerchandiseStorefront(key));
 return lines.map(line=>{
  const store=stores.get(line.storefront)!;
  const product=store.status==="ready"?store.products.find(item=>item.storefrontKey===line.storefrontKey):null;
  if(!product)throw new CommerceError("CART_PRODUCT_UNAVAILABLE",409);
  return {...product,quantity:line.quantity};
 });
}
