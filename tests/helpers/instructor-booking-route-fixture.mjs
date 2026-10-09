import {instructorBookingRequestFixture} from "./instructor-booking-request-fixture.mjs";
import {load} from "./studios-fixture.mjs";
export async function instructorBookingRouteFixture(t){
 const f=await instructorBookingRequestFixture(t),controls={configured:true};
 const body=await load("lib/server/odoo-bridge-body.ts");
 const native=await load("lib/server/odoo-native-commerce.ts",{...f.deps,createInstructorBookingRequests:f.serviceModule.createInstructorBookingRequests});
 const dependencies={...f.deps,...body,
  createTngoNativeCommerceInterface:options=>native.createTngoNativeCommerceInterface({...options,...controls.configured?{bookingRequests:f.requestOptions}:{}})};
 Object.assign(dependencies,await load("lib/server/booking-app-http.ts",dependencies));
 const route=await load("app/api/account/bookings/operations/route.ts",dependencies);
 const request=(value={action:"reserve",...f.selected},headers={},query="")=>new Request("http://fixture.test/api/account/bookings/operations"+query,
  {method:"POST",headers:{"content-type":"application/json",origin:"http://fixture.test",...headers},body:JSON.stringify(value)});
 const dispatch=(req=request())=>f.asCustomer(()=>route.POST(req));
 return {...f,request,dispatch,route,routeControls:controls};
}
