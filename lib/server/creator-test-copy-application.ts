import {createCreatorTestCopyNativeBilling} from "./creator-test-copy-native-billing";
import {createCreatorTestCopySubscriptionTransport} from "./creator-test-copy-subscription-transport";
import {CommerceError} from "../domain/commerce-policy";
import {getCreatorSubscriptionBilling} from "./creator-subscriptions";
import {getCustomerContext} from "./customer-context";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCreatorTestCopyRuntime} from "./creator-test-copy-subscription-runtime";
import {createCreatorTestCopyInvoiceTransport} from "./creator-test-copy-invoice-transport";
import {createCreatorTestCopyDocumentTransport} from "./creator-test-copy-document-transport";
import {createCreatorTestCopyInvoiceReader} from "./creator-test-copy-invoice-reader";
import {createCreatorRecurringMappings} from "./creator-native-subscription-mappings";
import {createCommittedCreatorInvoiceSource} from "./odoo-creator-invoice-source";
import {observeNativeCreatorInvoice,getCustomerNativeInvoiceHistory} from "./odoo-native-invoices";
import {createCreatorTestCopyDocumentReader} from "./creator-test-copy-document-reader";
import {createCreatorInvoiceDocuments} from "./creator-invoice-documents";
type Database=D1Database|D1DatabaseSession;
export const CREATOR_TEST_COPY_UUID="6321c716-9d7d-4ff7-beaa-c5753b20bdae";
export type CreatorTestCopyEnvironmentProof={nativeDatabaseUuid:string;applicationDatabaseUuid:string};
export type CreatorTestCopyApplicationOptions={
 db:Database;origin:string;getApiKey:()=>Promise<string>;fetch?:typeof fetch;timeoutMs?:number;
 invoiceMappings:Parameters<typeof createCreatorTestCopyInvoiceReader>[0]["mappings"];
 /** Trusted executor checks the authenticated native UUID and this DB's durable binding.
  * It must check durable metadata and current access/expiry, never accept request labels. */
 assertEnvironment:(db:Database)=>Promise<CreatorTestCopyEnvironmentProof>;
};
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** Current-account application caller for the replacement copy. No production fallback,
 * credential discovery, native writer, mapping creation or access grant. */
export async function createCreatorTestCopyApplication(options:CreatorTestCopyApplicationOptions){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||!options.db||typeof options.db.prepare!=="function"||typeof options.db.batch!=="function"
  ||typeof options.getApiKey!=="function"||typeof options.assertEnvironment!=="function"||typeof options.invoiceMappings?.get!=="function"
  ||options.fetch!==undefined&&typeof options.fetch!=="function"
  ||options.timeoutMs!==undefined&&(!Number.isSafeInteger(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_TEST_COPY_CONFIGURATION_INVALID",503);
 const origin=options.origin;let appUrl:URL;try{appUrl=new URL(origin);}catch{fail("CREATOR_TEST_COPY_CONFIGURATION_INVALID",503);}
 if(appUrl.protocol!=="https:"||appUrl.origin!==origin)fail("CREATOR_TEST_COPY_CONFIGURATION_INVALID",503);
 const raw=options.db,assertEnvironment=options.assertEnvironment,getApiKey=options.getApiKey,send=options.fetch??fetch,timeoutMs=options.timeoutMs;
 const mappingGet=options.invoiceMappings.get.bind(options.invoiceMappings),context=getCustomerContext(),identity=context?.user?structuredClone(context.user):null;
 function session(){const now=getCustomerContext();
  if(!identity||identity.provider!=="clerk"||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(identity.accountUserId)||!now?.clerkSessionPresent
   ||creatorPostingCanonical(now.user)!==creatorPostingCanonical(identity))fail("ACCOUNT_REQUIRED",401);
 }
 async function environment(){session();let proof:CreatorTestCopyEnvironmentProof;
  try{proof=await assertEnvironment(raw);}catch{fail("CREATOR_TEST_COPY_BINDING_UNAVAILABLE",503);}
  session();if(!proof||proof.nativeDatabaseUuid!==CREATOR_TEST_COPY_UUID||proof.applicationDatabaseUuid!==CREATOR_TEST_COPY_UUID)fail("CREATOR_TEST_COPY_IDENTITY_CHANGED");
  return proof;
 }
 await environment();
 const ownershipRepository=createCreatorRecurringMappings({db:raw}),ownershipSnapshots=new Map<string,string>();
 const db={prepare:raw.prepare.bind(raw),batch:async<T=unknown>(statements:D1PreparedStatement[])=>{
  await environment();const guards=[...ownershipSnapshots].map(([id,snapshot])=>ownershipRepository.guard(id,snapshot));
  const results=await raw.batch<T>([...guards,...statements,...guards]);await environment();return guards.length?results.slice(guards.length,-guards.length):results;
 }} as Database;
 const credential=async()=>{await environment();const key=await getApiKey();await environment();return key;};
 const fetchNative:typeof fetch=async(input,init)=>{await environment();const response=await send(input,init);
  try{await environment();}catch(error){await response.body?.cancel().catch(()=>{});throw error;}return response;
 };
 const transportOptions={getApiKey:credential,fetch:fetchNative,...(timeoutMs===undefined?{}:{timeoutMs})};
 const recurring=createCreatorTestCopyRuntime({db,...transportOptions});
 const nativeBilling=createCreatorTestCopyNativeBilling({db,subscriptionRead:createCreatorTestCopySubscriptionTransport(transportOptions).read,invoiceRead:createCreatorTestCopyInvoiceTransport(transportOptions)});
 const mappings={get:async(invoiceId:string)=>{await environment();const mapping=await mappingGet(invoiceId);await environment();return mapping;}};
 const ownership={get:async(id:string)=>{await environment();const current=await ownershipRepository.current(id);await environment();
  if(!current)return null;const prior=ownershipSnapshots.get(id);if(prior&&prior!==current.snapshot)fail("CREATOR_MAPPING_CHANGED");
  ownershipSnapshots.set(id,current.snapshot);return current.receipt.mapping;
 }};
 const invoices=createCreatorTestCopyInvoiceReader({mappings,ownership,read:createCreatorTestCopyInvoiceTransport(transportOptions)});
 const reader=createCreatorTestCopyDocumentReader({mappings,invoices,read:createCreatorTestCopyDocumentTransport(transportOptions)});
 const documents=createCreatorInvoiceDocuments({db,reader}),sources=createCommittedCreatorInvoiceSource({db});
 async function owned(invoiceId:string){session();const source=await sources.get(invoiceId);session();
  if(!source||source.accountUserId!==identity!.accountUserId)fail("CREATOR_INVOICE_NOT_FOUND",404);return source;
 }
 return Object.freeze({origin,
  async observeNativeBilling(){await environment();const result=await nativeBilling.observe(identity!.accountUserId);await environment();return result;},
  async subscriptionBilling(){await environment();const result=await getCreatorSubscriptionBilling(db,identity!);await environment();return result;},
  async observeSubscription(subscriptionId:string,revision:number){await environment();const result=await recurring.observeAccount(subscriptionId,revision);await environment();return result;},
  async observeInvoice(invoiceId:string){await owned(invoiceId);await environment();const result=await observeNativeCreatorInvoice(db,invoices,invoiceId);await owned(invoiceId);await environment();return result;},
  async downloadInvoice(invoiceId:string){if(invoiceId.startsWith("native_copy_invoice_")){await environment();return nativeBilling.document(identity!.accountUserId,invoiceId);}await owned(invoiceId);await environment();const result=await documents.download(identity!.accountUserId,invoiceId);await environment();return result;},
  async invoiceHistory(){await environment();const result=await nativeBilling.history(identity!.accountUserId)??await getCustomerNativeInvoiceHistory(db,identity!.accountUserId);await environment();return result;},
 });
}
