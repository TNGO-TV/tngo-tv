"use client";
import { CoursePaywallControl } from "./course-paywall-control";
import { useState, type FormEvent } from "react";
type Course={id:string;title:string;status:string;role:string;version:number;accessModel:string;paywallEnabled?:boolean;priceMinor:number|null;currency:string|null;commerce:null|{status:string;priceMinor:number;currency:string|null;mode:string;version:number}};
export function CoursePricingPanel({course,onChanged}:{course:Course;onChanged:()=>Promise<void>}) {
  const [access,setAccess]=useState(course.accessModel);
  const [price,setPrice]=useState(((course.priceMinor ?? 0)/100).toFixed(2));
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
  const editable=course.status === "draft" && ["owner","brand_admin","brand_editor"].includes(course.role);
  const exact=course.accessModel === "paid" && course.commerce?.status === "active" && course.commerce.mode === "test" && course.commerce.priceMinor === course.priceMinor && course.commerce.currency === course.currency;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(access === "paid" && !/^\d{1,7}(?:\.\d{1,2})?$/.test(price.trim())){setMessage("Enter a USD amount with no more than two decimal places.");return;}
    const [whole,fraction=""]=price.trim().split(".");const minor=access === "free"?0:Number(whole)*100+Number(fraction.padEnd(2,"0"));
    if(access === "paid" && minor<=0){setMessage("Paid courses need a price greater than zero.");return;}
    setBusy(true);setMessage("");
    try {
      const response=await fetch(`/api/academy-studio/courses/${encodeURIComponent(course.id)}/pricing`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({expectedVersion:course.version,accessModel:access,priceMinor:minor,currency:"USD"})});
      const result=await response.json() as {message?:string};if(!response.ok)throw new Error(result.message || "Pricing could not be saved.");
      await onChanged();setMessage("Draft pricing saved. Review and checkout activation are still required before sale.");
    }catch(error){setMessage(error instanceof Error?error.message:"Pricing could not be saved.");}finally{setBusy(false);}
  }
  return <section className="csPanel csForm"><header><div><p>CREATOR PRICING</p><h2>{course.title}</h2></div><span>{course.status}</span></header>
    <CoursePaywallControl course={course} onChanged={onChanged} />
    <p>Set the course price here. TNGo approves publication and activates checkout for the approved price.</p>
    <form onSubmit={save}><fieldset disabled={!editable || busy}><div className="csFormGrid">
      <label>Course access<select value={access} onChange={event=>setAccess(event.target.value)}><option value="free">Free course</option><option value="paid">One-time course purchase</option></select></label>
      <label>Currency<input value="USD" readOnly/></label>
      {access === "paid" && <label>Course price (USD)<input inputMode="decimal" value={price} onChange={event=>setPrice(event.target.value)} required placeholder="49.00"/></label>}
    </div><p><strong>Price preview: {access === "free" ? "Free" : /^\d+(?:\.\d{1,2})?$/.test(price)?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(price)):"Enter a valid price"}</strong></p>
      <button disabled={busy}>{busy?"Saving…":"Save draft pricing"}</button></fieldset></form>
    {!editable && <p>{course.status !== "draft" ? "Pricing is locked with the reviewed course. Price changes require a new draft and approval." : "Your role can view pricing. A course editor can change it."}</p>}
    {message && <p role="status">{message}</p>}
    <div className="csCommerce"><b>CHECKOUT STATUS</b><p>{course.accessModel === "free" ? "Free access — no checkout required." : exact ? "Stripe test checkout matches the saved course price." : "The saved course price does not have active matching test checkout."}</p><p>All checkout remains test-only. No real charges or creator payouts are enabled. The price preview is the course price, not a tax quote or earnings estimate.</p></div>
    <p>Revenue share, payout schedules, refunds, discounts and subscriptions are not configured. Creator application fees are separate from course prices.</p>
  </section>;
}
