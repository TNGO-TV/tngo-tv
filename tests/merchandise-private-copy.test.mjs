
import test from "node:test";
import assert from "node:assert/strict";
import {shippingFixture} from "./support/merchandise-shipping-fixture.mjs";
import {account} from "./support/merchandise-fixture.mjs";
const UUID="aff2f581-1fb0-4b2d-b93a-286a0c4386bd";
const profile={productId:11,carrierId:88,partnerId:101,shippingPartnerId:102,pricelistId:9};
test("private copy reads actual unpublished synthetic catalogue while production still rejects it",async t=>{
 const f=await shippingFixture(t);await f.start();
 f.records["product.product"][0].website_published=false;f.records["delivery.carrier"][0].website_published=false;
 const gateway=f.native.createOdooPrivateCopyMerchandiseGateway(f.transport,profile,async()=>UUID);
 const args=[account,f.records["sale.order"][0].client_order_ref,[{...f.source,quantity:2}],false,true];
 const draft=await gateway.quote(...args);assert.equal(draft.stage,"awaiting_delivery");
 const choices=await gateway.shippingChoices(account,draft,args[2]);assert.equal(choices.length,1);assert.equal(choices[0].carrierId,88);
 await assert.rejects(f.gateway.quote(...args),error=>error.code==="NATIVE_PRODUCT_CHANGED");
});
test("private copy rejects replacement identity before transport and wrong reviewed product/customer",async t=>{
 const f=await shippingFixture(t);await f.start();f.records["product.product"][0].website_published=false;
 const args=[account,f.records["sale.order"][0].client_order_ref,[{...f.source,quantity:2}],false,true];
 let calls=f.calls.length;
 await assert.rejects(f.native.createOdooPrivateCopyMerchandiseGateway(f.transport,profile,async()=>"other").quote(...args),e=>e.code==="PRIVATE_COPY_DATABASE_CHANGED");
 assert.equal(f.calls.length,calls);
 await assert.rejects(f.native.createOdooPrivateCopyMerchandiseGateway(f.transport,{...profile,partnerId:999},async()=>UUID).quote(...args),e=>e.code==="PRIVATE_COPY_CUSTOMER_CHANGED");
 await assert.rejects(f.native.createOdooPrivateCopyMerchandiseGateway(f.transport,{...profile,productId:999},async()=>UUID).quote(...args),e=>e.code==="NATIVE_PRODUCT_CHANGED");
});

test("activated copy profile rejects historical database before any native access",async t=>{
 const f=await shippingFixture(t);await f.start();
 f.records["product.product"][0].website_published=false;f.records["delivery.carrier"][0].website_published=false;
 const args=[account,f.records["sale.order"][0].client_order_ref,[{...f.source,quantity:2}],false,true];
 const before=f.calls.length;
 await assert.rejects(f.native.createOdooCurrentPrivateCopyMerchandiseGateway(f.transport,profile,async()=>UUID).quote(...args),e=>e.code==="PRIVATE_COPY_DATABASE_CHANGED");
 assert.equal(f.calls.length,before);
 const current="7b5caf59-f1b2-4360-ad45-d40e02741794";
 const gateway=f.native.createOdooCurrentPrivateCopyMerchandiseGateway(f.transport,profile,async()=>current);
 const draft=await gateway.quote(...args);assert.equal(draft.stage,"awaiting_delivery");
 assert.equal((await gateway.shippingChoices(account,draft,args[2])).length,1);
 await assert.rejects(f.native.createOdooPrivateCopyMerchandiseGateway(f.transport,profile,async()=>current).quote(...args),e=>e.code==="PRIVATE_COPY_DATABASE_CHANGED");
});
