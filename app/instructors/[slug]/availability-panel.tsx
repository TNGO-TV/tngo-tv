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
 const version = useRef(0);
 useEffect(() => () => { version.current++;active.current?.abort();active.current=null; },[slug]);
 function reset() { version.current++;active.current?.abort();active.current=null;setData(null);setError("");setLogin(false);setBusy(false); }
 async function check(event:React.FormEvent) {
  event.preventDefault();active.current?.abort();const controller=new AbortController();active.current=controller;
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
    || value.canReserve!==false || value.timezone!==new Intl.DateTimeFormat("en",{timeZone:timezone}).resolvedOptions().timeZone)
    throw Error("Available times could not be verified. Please try again.");
   setData(value);
  } catch (caught) {
   if (active.current===controller && version.current===requestVersion)
    setError(controller.signal.aborted ? "The availability check timed out. Please try again." : caught instanceof Error ? caught.message : "Available times could not load. Please try again.");
  } finally {
   clearTimeout(timer);if(active.current===controller){active.current=null;setBusy(false);}
  }
 }
 const zones=[...new Set([timezone,...timezoneOptions])];
 const format=(value:string) => new Intl.DateTimeFormat(undefined,{timeZone:data?.timezone ?? timezone,weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date(value));
 return <div className="instructorAvailability">
  <p>Check a seven-day window. Times are shown in your selected time zone.</p>
  <form onSubmit={check}>
   <fieldset disabled={busy}>
    <label>Starting date<input type="date" required value={date} onChange={event=>{reset();setDate(event.target.value);}}/></label>
    <label>Time zone<select aria-label="Time zone" value={timezone} onChange={event=>{reset();setTimezone(event.target.value);}}>{zones.map(zone=><option key={zone} value={zone}>{zone.replaceAll("_"," ")}</option>)}</select></label>
    <label>People<input type="number" min="1" max="100" step="1" required value={capacity} onChange={event=>{reset();setCapacity(event.target.value);}}/></label>
    <button type="submit">{busy?"Checking times…":"Check available times"}</button>
   </fieldset>
  </form>
  {busy&&<p role="status">Checking current availability…</p>}
  {error&&<p role="alert">{error}</p>}
  {login&&<Link href={"/sign-in?redirect_url="+encodeURIComponent("/instructors/"+slug+"#instructor-availability")}>Sign in</Link>}
  {data&&<>
   <p role="status">{data.status==="none"?"No available times were found in this window. Try another date.":data.slots.length+" available time"+(data.slots.length===1?"":"s")+" found."}</p>
   {data.slots.length>0&&<ul className="instructorSlots">{data.slots.map(slot=><li key={slot.startsAt+slot.endsAt}>
    <time dateTime={slot.startsAt}>{format(slot.startsAt)}</time><span>to {format(slot.endsAt)}</span>
   </li>)}</ul>}
   <p className="instructorAvailabilityNote">This check does not reserve a place. Online reservations are not enabled yet.</p>
  </>}
 </div>;
}
