import {notFound} from 'next/navigation';
import {odooEnabled} from '../../lib/server/odoo-enabled';
export default function ShopLayout({children}:{children:React.ReactNode}){if(!odooEnabled())notFound();return children;}
