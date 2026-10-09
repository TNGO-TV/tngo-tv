from pathlib import Path
import json
r=Path(__file__).resolve().parents[4]
e=Path(__file__).parent
v=json.loads((e/'install-corrected.json').read_text());assert v['completed'] and v['after']=='7b5caf59-f1b2-4360-ad45-d40e02741794'
f=v['fixture'];a=json.loads((e/'artifact-calendar-corrected.json').read_text())
profile={'origin':v['origin'],'uuid':v['after'],'module':a['module'],'typeId':f['typeId'],'resourceId':f['resourceId'],'customerId':f['customerId'],'timezone':'America/Los_Angeles','reservationSha256':a['actionHashes']['reserve_booking.xml'],'cancellationSha256':a['actionHashes']['cancel_booking.xml'],'availabilitySha256':a['actionHashes']['read_slots.xml'],'eventSnapshotSha256':a['actionHashes']['read_event.xml']}
(r/'lib/server/odoo-booking-fresh-copy-profile.ts').write_text('/** Separately pinned activated copy. IDs discovered by import readback; old profile unchanged. */\nexport const FRESH_BOOKING_COPY=Object.freeze('+json.dumps(profile,indent=1)+' as const);\n')
def edit(path,changes,imp=None):
 p=r/path;s=p.read_text()
 for old,new in changes:
  assert old in s,(path,old)
  s=s.replace(old,new)
 if imp:s='import {FRESH_BOOKING_COPY} from "'+imp+'";\n'+s
 p.write_text(s)
# New factory selection is trusted composition, never a caller-supplied host/hash.
edit('lib/server/odoo-booking-json2.ts',[
 ('function createBookingJson2(options:BookingJson2Options,origin:string)', 'export function createOdooBookingFreshCopyJson2(options:BookingJson2Options){return createBookingJson2(options,FRESH_BOOKING_COPY.origin,true); }\nfunction createBookingJson2(options:BookingJson2Options,origin:string,freshCopy=false)'),
 (' if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);\n if(!options', ' const copyUuid=freshCopy?FRESH_BOOKING_COPY.uuid:"aff2f581-1fb0-4b2d-b93a-286a0c4386bd",copyModule=freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_private_copy",actionModule=freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online",typeId=freshCopy?FRESH_BOOKING_COPY.typeId:1,resourceId=freshCopy?FRESH_BOOKING_COPY.resourceId:1;\n if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);\n if(!options'),
 ('context.active_id!==1||stable(context.active_ids)!=="[1]"','context.active_id!==typeId||stable(context.active_ids)!==stable([typeId])'),
 ('["tngo_booking_operations_private_copy","read_private_booking_', '[copyModule,"read_private_booking_'),
 ('["tngo_booking_operations_online","reserve_test_booking"','[actionModule,"reserve_test_booking"'),('["tngo_booking_operations_online","cancel_test_booking"','[actionModule,"cancel_test_booking"'),
 ('value.databaseIdentity!=="aff2f581-1fb0-4b2d-b93a-286a0c4386bd"','value.databaseIdentity!==copyUuid'),('value.typeId!==1||value.assignmentId!==1','value.typeId!==typeId||value.assignmentId!==resourceId'),
 ('[["module","=","tngo_booking_operations_private_copy"]','[["module","=",copyModule]'),
 ('!==PRIVATE_COPY_AVAILABILITY_SHA256','!==(freshCopy?FRESH_BOOKING_COPY.availabilitySha256:PRIVATE_COPY_AVAILABILITY_SHA256)'),('!==PRIVATE_COPY_EVENT_SNAPSHOT_SHA256','!==(freshCopy?FRESH_BOOKING_COPY.eventSnapshotSha256:PRIVATE_COPY_EVENT_SNAPSHOT_SHA256)'),
 ('active_model:"appointment.type",active_id:1,active_ids:[1]','active_model:"appointment.type",active_id:typeId,active_ids:[typeId]')], './odoo-booking-fresh-copy-profile')
for kind in ['reservation','cancellation']:
 path='lib/server/odoo-online-booking-'+kind+'.ts';factory='Reservation' if kind=='reservation' else 'Cancellation';const='PRIVATE_COPY_'+kind.upper()+'_SHA256';verb='reserve' if kind=='reservation' else 'cancel';method='xmlid' if kind=='reservation' else 'external'
 edit(path,[(f'createOdooPrivateCopyBooking{factory}(options:ActionOptions){{return createAction(options,{const});}}',f'createOdooPrivateCopyBooking{factory}(options:ActionOptions,freshCopy=false){{return createAction(options,freshCopy?FRESH_BOOKING_COPY.{kind}Sha256:{const},freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online");}}'),('function createAction(options:ActionOptions,sourceSha256:string)','function createAction(options:ActionOptions,sourceSha256:string,actionModule="tngo_booking_operations_online")'),(f'await {method}("tngo_booking_operations_online","{verb}_test_booking"',f'await {method}(actionModule,"{verb}_test_booking"')], './odoo-booking-fresh-copy-profile')
edit('lib/domain/booking-mappings.ts',[
 ('privateCopyBookingPolicySupportsReserve(value:BookingOfferingPolicy)','privateCopyBookingPolicySupportsReserve(value:BookingOfferingPolicy,freshCopy=false)'),('p.assignmentIds[0]===1','p.assignmentIds[0]===(freshCopy?FRESH_BOOKING_COPY.resourceId:1)'),
 ('parsePrivateCopyBookingMappingEvidence(v:unknown):BookingMappingEvidence{return parseEvidence(v,true);}','parsePrivateCopyBookingMappingEvidence(v:unknown,freshCopy=false):BookingMappingEvidence{return parseEvidence(v,true,freshCopy);}'),('function parseEvidence(v:unknown,privateCopy:boolean)','function parseEvidence(v:unknown,privateCopy:boolean,freshCopy=false)'),
 ('privateCopy?PRIVATE_COPY_RESERVATION_SHA256','privateCopy?(freshCopy?FRESH_BOOKING_COPY.reservationSha256:PRIVATE_COPY_RESERVATION_SHA256)'),('privateCopy?PRIVATE_COPY_CANCELLATION_SHA256','privateCopy?(freshCopy?FRESH_BOOKING_COPY.cancellationSha256:PRIVATE_COPY_CANCELLATION_SHA256)'),('privateCopyBookingPolicySupportsReserve(policy)','privateCopyBookingPolicySupportsReserve(policy,freshCopy)')], '../server/odoo-booking-fresh-copy-profile')
edit('lib/server/instructor-booking-mappings.ts',[
 ('createPrivateCopyInstructorBookingMappings(options:MappingOptions){return createMappings(options,true);}','createPrivateCopyInstructorBookingMappings(options:MappingOptions,freshCopy=false){return createMappings(options,true,freshCopy);}'),('function createMappings({db,now=Date.now}:MappingOptions,privateCopy:boolean)','function createMappings({db,now=Date.now}:MappingOptions,privateCopy:boolean,freshCopy=false)'),('privateCopy?parsePrivateCopyBookingMappingEvidence:parseBookingMappingEvidence','privateCopy?(v:unknown)=>parsePrivateCopyBookingMappingEvidence(v,freshCopy):parseBookingMappingEvidence'),
 ('mapping.appointmentTypeId!==1||mapping.assignmentId!==1||mapping.customerPartnerId!==61','mapping.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||mapping.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||mapping.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)')], './odoo-booking-fresh-copy-profile')
edit('lib/server/odoo-appointment-availability.ts',[
 ('createOdooPrivateCopyAppointmentAvailability(options:AvailabilityOptions){return createAvailability(options,true);}','createOdooPrivateCopyAppointmentAvailability(options:AvailabilityOptions,freshCopy=false){return createAvailability(options,true,freshCopy);}'),('function createAvailability(options:AvailabilityOptions,privateCopy:boolean)','function createAvailability(options:AvailabilityOptions,privateCopy:boolean,freshCopy=false)'),
 ('m.appointmentTypeId!==1||m.assignmentId!==1||m.customerPartnerId!==61','m.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||m.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||m.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)'),('type.appointment_tz!=="UTC"','type.appointment_tz!==(freshCopy?FRESH_BOOKING_COPY.timezone:"UTC")')], './odoo-booking-fresh-copy-profile')
print('Prepared separate profile, closed transport, action adapters, mapping store and availability')

edit('lib/server/odoo-booking-mapping-verifier.ts',[
 ('createOdooBookingJson2,createOdooBookingCopyJson2','createOdooBookingJson2,createOdooBookingCopyJson2,createOdooBookingFreshCopyJson2'),
 ('createOdooBookingCopyMappingVerifier(options:Options){return createMappingVerifier(options,createOdooBookingCopyJson2,true);}','createOdooBookingCopyMappingVerifier(options:Options,freshCopy=false){return createMappingVerifier(options,freshCopy?createOdooBookingFreshCopyJson2:createOdooBookingCopyJson2,true,freshCopy);}'),
 ('createTransport:typeof createOdooBookingJson2,privateCopy=false)','createTransport:typeof createOdooBookingJson2,privateCopy=false,freshCopy=false)'),
 ('kind==="reservation"?PRIVATE_COPY_RESERVATION_SHA256:PRIVATE_COPY_CANCELLATION_SHA256','kind==="reservation"?(freshCopy?FRESH_BOOKING_COPY.reservationSha256:PRIVATE_COPY_RESERVATION_SHA256):(freshCopy?FRESH_BOOKING_COPY.cancellationSha256:PRIVATE_COPY_CANCELLATION_SHA256)'),
 ('["tngo_booking_operations_online",actionName','[freshCopy?FRESH_BOOKING_COPY.module:"tngo_booking_operations_online",actionName'),
 ('mapping.appointmentTypeId!==1||mapping.assignmentId!==1||mapping.customerPartnerId!==61','mapping.appointmentTypeId!==(freshCopy?FRESH_BOOKING_COPY.typeId:1)||mapping.assignmentId!==(freshCopy?FRESH_BOOKING_COPY.resourceId:1)||mapping.customerPartnerId!==(freshCopy?FRESH_BOOKING_COPY.customerId:61)'),
 ('offering.appointment_tz!=="UTC"','offering.appointment_tz!==(freshCopy?FRESH_BOOKING_COPY.timezone:"UTC")'),
 ('(privateCopy?parsePrivateCopyBookingMappingEvidence:parseBookingMappingEvidence)','(privateCopy?(v:unknown)=>parsePrivateCopyBookingMappingEvidence(v,freshCopy):parseBookingMappingEvidence)'),
 ('privateCopyBookingPolicySupportsReserve(after.policy)','privateCopyBookingPolicySupportsReserve(after.policy,freshCopy)')], './odoo-booking-fresh-copy-profile')
edit('lib/server/odoo-native-commerce.ts',[
 ('createTngoPrivateCopyNativeCommerceInterface(options:NativeCommerceOptions){return createNativeCommerce(options,true);}','createTngoPrivateCopyNativeCommerceInterface(options:NativeCommerceOptions,freshCopy=false){return createNativeCommerce(options,true,freshCopy);}'),('function createNativeCommerce(options:NativeCommerceOptions,privateCopy:boolean)','function createNativeCommerce(options:NativeCommerceOptions,privateCopy:boolean,freshCopy=false)'),
 ('(privateCopy?createOdooPrivateCopyAppointmentAvailability:createOdooAppointmentAvailability)(options.availability)','(privateCopy?createOdooPrivateCopyAppointmentAvailability:createOdooAppointmentAvailability)(options.availability,freshCopy)')])
edit('lib/server/odoo-booking-isolated-session.ts', [('origin:typeof APPOINTMENT_TEST_COPY_ORIGIN;','origin:typeof APPOINTMENT_TEST_COPY_ORIGIN|"https://tngo-tv-qa-20261009.odoo.com";')])
edit('lib/server/odoo-booking-isolated-json2.ts',[
 ('{createOdooBookingCopyJson2}','{createOdooBookingCopyJson2,createOdooBookingFreshCopyJson2}'),
 ('export function createOdooBookingIsolatedJson2(options:IsolatedBookingJson2Options){','export function createOdooBookingIsolatedJson2(options:IsolatedBookingJson2Options){return createIsolatedJson2(options,false); }\nexport function createOdooBookingFreshIsolatedJson2(options:IsolatedBookingJson2Options){return createIsolatedJson2(options,true); }\nfunction createIsolatedJson2(options:IsolatedBookingJson2Options,freshCopy:boolean){\n const origin=freshCopy?FRESH_BOOKING_COPY.origin:APPOINTMENT_TEST_COPY_ORIGIN,uuid=freshCopy?FRESH_BOOKING_COPY.uuid:"aff2f581-1fb0-4b2d-b93a-286a0c4386bd",typeId=freshCopy?FRESH_BOOKING_COPY.typeId:1,resourceId=freshCopy?FRESH_BOOKING_COPY.resourceId:1;'),
 ('options.binding.origin!==APPOINTMENT_TEST_COPY_ORIGIN||options.binding.databaseIdentity!=="aff2f581-1fb0-4b2d-b93a-286a0c4386bd"','options.binding.origin!==origin||options.binding.databaseIdentity!==uuid')
 ], './odoo-booking-fresh-copy-profile')
# Replace only the route prefix after binding selection; destination remains exact.
p=r/'lib/server/odoo-booking-isolated-json2.ts';s=p.read_text()
s=s.replace('  const model=/^https:', '  if(new URL(url).origin!==origin)fail();\n  const routeUrl=url.replace(origin,APPOINTMENT_TEST_COPY_ORIGIN);\n  const model=/^https:').replace('.exec(url);','.exec(routeUrl);')
s=s.replace('const transport=createOdooBookingCopyJson2(', 'const transport=(freshCopy?createOdooBookingFreshCopyJson2:createOdooBookingCopyJson2)(').replace('q.typeId!==1||q.assignmentId!==1','q.typeId!==typeId||q.assignmentId!==resourceId').replace('resource_selected_id:"1"','resource_selected_id:String(resourceId)').replace('available_resources:[{id:1,capacity:1}]','available_resources:[{id:resourceId,capacity:1}]');p.write_text(s)
edit('lib/server/isolated-booking-app.ts',[
 ('{createOdooBookingIsolatedJson2,type','{createOdooBookingIsolatedJson2,createOdooBookingFreshIsolatedJson2,type'),
 ('export function createIsolatedBookingApp(options:IsolatedBookingAppOptions){','export function createIsolatedBookingApp(options:IsolatedBookingAppOptions){return createBookingApp(options,false); }\nexport function createFreshIsolatedBookingApp(options:IsolatedBookingAppOptions){return createBookingApp(options,true); }\nfunction createBookingApp(options:IsolatedBookingAppOptions,freshCopy:boolean){\n const databaseUuid=freshCopy?FRESH_BOOKING_COPY.uuid:ISOLATED_BOOKING_DATABASE_UUID;'),
 ('options.binding?.databaseIdentity!==ISOLATED_BOOKING_DATABASE_UUID','options.binding?.databaseIdentity!==databaseUuid||freshCopy&&options.transportKind!=="json2"'),
 ('return createOdooBookingIsolatedJson2({','return (freshCopy?createOdooBookingFreshIsolatedJson2:createOdooBookingIsolatedJson2)({'),
 ('proof.nativeDatabaseUuid!==ISOLATED_BOOKING_DATABASE_UUID||proof.applicationDatabaseUuid!==ISOLATED_BOOKING_DATABASE_UUID','proof.nativeDatabaseUuid!==databaseUuid||proof.applicationDatabaseUuid!==databaseUuid'),
 ('({db:scopedDb,now});','({db:scopedDb,now},freshCopy);'),
 ('({rpc:transport.rpc,descriptor:reservation,mappings,source})','({rpc:transport.rpc,descriptor:reservation,mappings,source},freshCopy)'),
 ('({rpc:transport.rpc,descriptor:cancellation,source:{get:id=>source(request,id)}})','({rpc:transport.rpc,descriptor:cancellation,source:{get:id=>source(request,id)}},freshCopy)'),
 ('(availabilityOptions),mappings,native:executor,now}});','(availabilityOptions,freshCopy),mappings,native:executor,now}},freshCopy);')], './odoo-booking-fresh-copy-profile')
print('Prepared complete separate fresh-copy app composition; existing factories retain old profile')
