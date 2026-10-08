import {createTngoOdooReadTransport} from "./odoo-native-read-transport";
import {createNativeCreatorInvoiceReader} from "./odoo-native-invoice-reader";
import {createCreatorInvoiceDocumentTransport} from "./creator-invoice-document-transport";
import {createCreatorInvoiceDocumentReader} from "./creator-invoice-document-reader";
import {createCreatorInvoiceDocumentHttp} from "./creator-invoice-document-http";
import {createCreatorInvoiceDocuments} from "./creator-invoice-documents";
type Mappings=Parameters<typeof createNativeCreatorInvoiceReader>[0]["mappings"];
/** Read-only composition using the existing protected key callback and server mappings. No runtime activation. */
export function createCreatorInvoiceDocumentBackend(options:{db:D1Database|D1DatabaseSession;getApiKey:()=>Promise<string>;mappings:Mappings;fetch?:typeof fetch}){
 const reader=createCreatorInvoiceDocumentReader({mappings:options.mappings,
  invoices:createNativeCreatorInvoiceReader({mappings:options.mappings,read:createTngoOdooReadTransport({getApiKey:options.getApiKey,fetch:options.fetch})}),
  read:createCreatorInvoiceDocumentTransport({getApiKey:options.getApiKey,fetch:options.fetch})});
 const serviceOptions={db:options.db,reader};
 return {documents:createCreatorInvoiceDocuments(serviceOptions),POST:createCreatorInvoiceDocumentHttp(serviceOptions)};
}
