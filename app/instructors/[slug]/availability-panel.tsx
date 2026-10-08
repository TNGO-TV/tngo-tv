"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import { availabilityWindow, localCalendarDate } from "../../../lib/domain/instructor-availability";
import type { InstructorAvailability } from "../../../lib/server/instructor-availability";
export default function InstructorAvailabilityPanel({ slug }: { slug: string }) {
 const enabled = useCustomerSessionEnabled();
 return enabled ? <AuthenticatedAvailability slug={slug}/> : <AvailabilityWorkspace key={slug} slug={slug}/>;
}
function AuthenticatedAvailability({slug}:{slug:string}) {
 const {isLoaded,isSignedIn,userId,sessionId} = useAuth();
 if (!isLoaded) return <p role="status">Checking your account…</p>;
 if (!isSignedIn || !userId || !sessionId) return <p><Link href={"/sign-in?redirect_url="+encodeURIComponent("/instructors/"+slug+"#instructor-availability")}>Sign in to check available times</Link></p>;
 return <AvailabilityWorkspace key={JSON.stringify([slug,userId,sessionId])} slug={slug}/>;
}
type Reservation = {id:string;status:"prepared"|"executing"|"outcome_unknown"|"confirmed"|"rejected";bookingId:string|null;bookingStatus:"request"|"booked"|"cancelled"|"attended"|"no_show"|null};
type Selection = {action:"reserve";requestId:string;accountScope:string;instructorSlug:string;startsAt:string;endsAt:string;capacity:number;query:{startUtc:string;endUtc:string;timezone:string}};
const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const instant=(value:unknown):value is string=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function reservation(value:unknown):value is Reservation{
 return isObject(value)&&typeof value.id==="string"&&/^booking_op_[a-f0-9]{64}$/.test(value.id)&&value.kind==="reserve"
  &&typeof value.status==="string"&&["prepared","executing","outcome_unknown","confirmed","rejected"].includes(value.status)
  &&(value.bookingId===null||typeof value.bookingId==="string"&&/^instructor_[a-f0-9]{64}$/.test(value.bookingId))
  &&(value.status!=="confirmed"||value.bookingId!==null&&["request","booked","cancelled","attended","no_show"].includes(String(value.bookingStatus)));
}
const timezoneOptions = ["UTC","America/New_York","America/Chicago","America/Denver","America/Los_Angeles","Europe/London","Europe/Berlin","Africa/Johannesburg","Asia/Singapore","Asia/Tokyo"];
export function AvailabilityWorkspace({slug}:{slug:string}) {
 const [date,setDate] = useState(localCalendarDate);
 const [timezone,setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
 const [capacity,setCapacity] = useState("1");
 const [data,setData] = useState<InstructorAvailability|null>(null);
 const [error,setError] = useState("");
 const [login,setLogin] = useState(false);
 const [busy,setBusy] = useState(false);
 const active = useRef<AbortController|null>(null);
 const mutation = useRef<AbortController|null>(null);
 const selection = useRef<Selection|null>(null);
 const [operation,setOperation] = useState<Reservation|null>(null);
 const [reservationNotice,setReservationNotice] = useState("");
 const [reserving,setReserving] = useState(false);
 const [retry,setRetry] = useState(false);
 const version = useRef(0);
 useEffect(() => () => { version.current++;active.current?.abort();active.current=null;mutation.current?.abort();mutation.current=null; },[slug]);
 function reset() { selection.current=null;setOperation(null);setReservationNotice("");setRetry(false);version.current++;active.current?.abort();active.current=null;setData(null);setError("");setLogin(false);setBusy(false); }
 async function check(event:React.FormEvent) {
  event.preventDefault();if(mutation.current||retry)return;selection.current=null;setOperation(null);setReservationNotice("");active.current?.abort();const controller=new AbortController();active.current=controller;
  const requestVersion=++version.current;
  setData(null);setError("");setLogin(false);setBusy(true);
  const timer=setTimeout(()=>controller.abort(),15000);
  try {
   const window=availabilityWindow(date,timezone);
   const response=await fetch("/api/account/instructors/"+encodeURIComponent(slug)+"/availability",{
    method:"POST",headers:{"content-type":"application/json"},cache:"no-store",signal:controller.signal,
    body:JSON.stringify({...window,timezone,capacity:Number(capacity)})});
   if (active.current!==controller || version.current!==requestVersion || controller.signal.aborted) return;
   if (response.status===401 || response.status===403) {setLogin(true);throw Error("Sign in again to check available times.");}
   let value: InstructorAvailability & {code?:string};
   try { value=await response.json(); } catch { throw Error("Available times could not load. Please try again."); }
   if (active.current!==controller || version.current!==requestVersion || controller.signal.aborted) return;
   if (!response.ok) {
    if (value.code==="APPOINTMENT_AVAILABILITY_UNAVAILABLE" || value.code==="APPOINTMENT_OFFERING_UNAVAILABLE")
     throw Error("Online availability is not open for this instructor yet.");
    if (value.code==="INSTRUCTOR_NOT_FOUND") throw Error("This instructor is no longer available.");
    if (response.status===409) throw Error("Availability changed. Check again for current times.");
    if (response.status===400) throw Error("Check your starting date, time zone and number of people.");
    throw Error("Available times could not load. Please try again.");
   }
   if (value.instructor?.slug!==slug || !Array.isArray(value.slots) || !["available","none"].includes(value.status)
    || typeof value.canReserve!=="boolean" || !/^[a-f0-9]{64}$/.test(value.accountScope) || value.capacity!==Number(capacity)
    || value.startUtc!==window.startUtc || value.endUtc!==window.endUtc || value.slots.length>5000
    || value.slots.some(slot=>!instant(slot.startsAt)||!instant(slot.endsAt)||slot.startsAt>=slot.endsAt||slot.capacity!==Number(capacity)
      || Date.parse(slot.startsAt)<Date.parse(window.startUtc)||Date.parse(slot.endsAt)>Date.parse(window.endUtc))
    || value.timezone!==new Intl.DateTimeFormat("en",{timeZone:timezone}).resolvedOptions().timeZone)
    throw Error("Available times could not be verified. Please try again.");
   setData(value);
  } catch (caught) {
   if (active.current===controller && version.current===requestVersion)
    setError(controller.signal.aborted ? "The availability check timed out. Please try again." : caught instanceof Error ? caught.message : "Available times could not load. Please try again.");
  } finally {
   clearTimeout(timer);if(active.current===controller){active.current=null;setBusy(false);}
  }
 }
 async function reserve(slot?:InstructorAvailability["slots"][number]) {
  if(mutation.current||active.current)return;
  if(slot){
   if(!data?.canReserve||selection.current)return;
   selection.current={action:"reserve",requestId:crypto.randomUUID(),accountScope:data.accountScope,instructorSlug:slug,
    startsAt:slot.startsAt,endsAt:slot.endsAt,capacity:slot.capacity,
    query:{startUtc:data.startUtc,endUtc:data.endUtc,timezone:data.timezone}};
  }
  const selected=selection.current;if(!selected)return;
  const controller=new AbortController();mutation.current=controller;
  const requestVersion=version.current;setReserving(true);setError("");setReservationNotice("");
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   // Repeating the original selection recovers the same durable operation after a lost reply.
   const response=await fetch("/api/account/bookings/operations",{method:"POST",headers:{"content-type":"application/json"},
    cache:"no-store",signal:controller.signal,body:JSON.stringify(selected)});
   if(mutation.current!==controller||version.current!==requestVersion||controller.signal.aborted)return;
   if(response.status===401||response.status===403){setLogin(true);setData(null);throw Error("Sign in again to check this reservation.");}
   const value:unknown=await response.json().catch(()=>null);
   if(mutation.current!==controller||version.current!==requestVersion||controller.signal.aborted)return;
   if(!response.ok){
    if(isObject(value)&&["BOOKING_SLOT_CHANGED","BOOKING_SLOT_EXPIRED","BOOKING_SELECTION_INVALID"].includes(String(value.code))){
     selection.current=null;setRetry(false);setData(null);setError("That time is no longer available. Check current times and choose again.");return;
    }
    if(response.status===409)throw Error("The booking details changed. Check this request before choosing another time.");
    if(response.status===503)throw Error("Your reservation could not be confirmed yet. Check this request again.");
    throw Error("Your reservation could not be confirmed. Check this request again.");
   }
   if(!reservation(value)||operation&&value.id!==operation.id)throw Error("Your reservation could not be verified. Check this request again.");
   setOperation(value);
   if(value.status==="confirmed"){
    setRetry(false);
    const notices={request:"Your request is awaiting instructor confirmation.",booked:"Your reservation is confirmed.",
     cancelled:"This reservation has been canceled.",attended:"This session is recorded as attended.",no_show:"This session is recorded as not attended."};
    setReservationNotice(notices[value.bookingStatus!]+" View your bookings for its details.");
   }
   else if(value.status==="rejected"){setRetry(false);setReservationNotice("This reservation was not accepted. Check available times again.");selection.current=null;}
   else{setRetry(true);setReservationNotice("Your request is saved. Confirmation is pending; check this request before reserving another time.");}
  }catch(caught){
   if(mutation.current===controller&&version.current===requestVersion){
    setRetry(true);setError(controller.signal.aborted?"Confirmation timed out. Check this request again before reserving another time.":caught instanceof Error?caught.message:"Your reservation could not be confirmed. Check this request again.");
   }
  }finally{clearTimeout(timer);if(mutation.current===controller){mutation.current=null;setReserving(false);}}
 }
 const zones=[...new Set([timezone,...timezoneOptions])];
 const format=(value:string) => new Intl.DateTimeFormat(undefined,{timeZone:data?.timezone ?? timezone,weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date(value));
 return <div className="instructorAvailability">
  <p>Check a seven-day window. Times are shown in your selected time zone.</p>
  <form onSubmit={check}>
   <fieldset disabled={busy||reserving||retry}>
    <label>Starting date<input type="date" required value={date} onChange={event=>{reset();setDate(event.target.value);}}/></label>
    <label>Time zone<select aria-label="Time zone" value={timezone} onChange={event=>{reset();setTimezone(event.target.value);}}>{zones.map(zone=><option key={zone} value={zone}>{zone.replaceAll("_"," ")}</option>)}</select></label>
    <label>People<input type="number" min="1" max="100" step="1" required value={capacity} onChange={event=>{reset();setCapacity(event.target.value);}}/></label>
    <button type="submit">{busy?"Checking times…":"Check available times"}</button>
   </fieldset>
  </form>
  {busy&&<p role="status">Checking current availability…</p>}
  {error&&<p role="alert">{error}</p>}
  {reserving&&<p role="status">Checking your reservation…</p>}
  {reservationNotice&&<p role="status">{reservationNotice}</p>}
  {retry&&<button disabled={reserving} onClick={()=>void reserve()}>Check reservation</button>}
  {operation?.status==="confirmed"&&<Link href="/account/bookings">View your bookings</Link>}
  {login&&<Link href={"/sign-in?redirect_url="+encodeURIComponent("/instructors/"+slug+"#instructor-availability")}>Sign in</Link>}
  {data&&<>
   <p role="status">{data.status==="none"?"No available times were found in this window. Try another date.":data.slots.length+" available time"+(data.slots.length===1?"":"s")+" found."}</p>
   {data.slots.length>0&&<ul className="instructorSlots">{data.slots.map(slot=><li key={slot.startsAt+slot.endsAt}>
    <time dateTime={slot.startsAt}>{format(slot.startsAt)}</time><span>to {format(slot.endsAt)}</span>
    {data.canReserve&&<button disabled={reserving||retry||operation?.status==="confirmed"} onClick={()=>void reserve(slot)}>Reserve time</button>}
   </li>)}</ul>}
   <p className="instructorAvailabilityNote">{data.canReserve?"Choose a time to request a reservation. A place is reserved only when confirmation is shown.":"This check does not reserve a place. Online reservations are not enabled yet."}</p>
  </>}
 </div>;
}
