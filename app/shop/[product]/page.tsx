import {ShopShell} from '../shop-shell';
import {ShopApp} from '../shop-app';
export const metadata={title:'Product | TNGO TV'};
export default async function ProductPage({params}:{params:Promise<{product:string}>}){const {product}=await params;return <ShopShell><ShopApp mode="product" id={product}/></ShopShell>;}
