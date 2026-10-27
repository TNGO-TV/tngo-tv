import {env} from 'cloudflare:workers';
import {isOdooEnabled} from '../domain/odoo-enabled';
export function odooEnabled(){return isOdooEnabled((env as unknown as {ODOO_ENABLED?:string}).ODOO_ENABLED);}
export function requireOdooEnabled(){if(!odooEnabled())throw new Error('ODOO_DISABLED');}
export function odooDisabledResponse(){return Response.json({message:'Unavailable.'},{status:404,headers:{'cache-control':'private, no-store'}});}
