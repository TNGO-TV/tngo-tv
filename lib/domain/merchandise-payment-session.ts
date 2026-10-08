export type MerchandisePaymentSession={schemaVersion:1;orderId:string;accountScope:string;orderVersion:number;mode:"test";
 paymentIntentId:string;clientSecret:string;publishableKey:string;status:string;appReturnUrl:string};
export type MerchandisePaymentScope={orderId:string;accountScope:string;orderVersion:number;origin:string};
/** Transient owning-account response only. Never an order receipt or proof of payment. */
export function validateMerchandisePaymentSession(input:unknown,expected:MerchandisePaymentScope):MerchandisePaymentSession{
 const fail=():never=>{throw new Error("PAYMENT_SESSION_INVALID");};
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!=="accountScope appReturnUrl clientSecret mode orderId orderVersion paymentIntentId publishableKey schemaVersion status")fail();
 const value=input as MerchandisePaymentSession;
 if(value.schemaVersion!==1||value.mode!=="test"||!/^merch_[a-f0-9]{64}$/.test(value.orderId)||value.orderId!==expected.orderId
  ||!/^[a-f0-9]{64}$/.test(value.accountScope)||value.accountScope!==expected.accountScope||!Number.isSafeInteger(value.orderVersion)||value.orderVersion<1||value.orderVersion!==expected.orderVersion
  ||!/^pi_[A-Za-z0-9]{1,180}$/.test(value.paymentIntentId)||typeof value.clientSecret!=="string"||!new RegExp("^"+value.paymentIntentId+"_secret_[A-Za-z0-9]{1,180}$").test(value.clientSecret)
  ||!/^pk_test_[A-Za-z0-9]{1,180}$/.test(value.publishableKey)||!["requires_payment_method","requires_confirmation","requires_action","processing","succeeded"].includes(value.status))fail();
 let origin:URL,returnUrl:URL;try{origin=new URL(expected.origin);returnUrl=new URL(value.appReturnUrl);}catch{fail();}
 if(origin!.protocol!=="https:"||origin!.origin!==expected.origin||returnUrl!.origin!==origin!.origin||returnUrl!.username||returnUrl!.password
  ||returnUrl!.pathname!=="/shop/orders/"+value.orderId||returnUrl!.search||returnUrl!.hash||returnUrl!.href!==value.appReturnUrl)fail();
 return {...value};
}
