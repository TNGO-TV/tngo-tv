"use client";
import { useEffect, useState, type FormEvent } from "react";
export function CourseCoverPanel({course,onChanged}:{course:{id:string;version:number;status:string;role:string};onChanged:()=>Promise<void>}) {
  const [cover,setCover]=useState<{assetId:string;altText:string;rightsOwner:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const base=`/api/academy-studio/courses/${encodeURIComponent(course.id)}/cover`;
  const editable=course.status === "draft" && ["owner","brand_admin","brand_editor"].includes(course.role);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(base,{cache:"no-store",signal:controller.signal}).then(async(response)=>{
      const data=await response.json() as {message?:string;cover:{assetId:string;altText:string;rightsOwner:string}|null;assetId:string;altText:string};if(!response.ok)throw new Error(data.message || "Cover could not be loaded.");
      if(!controller.signal.aborted)setCover(data.cover);
    }).catch((error)=>{if(!controller.signal.aborted)setMessage(error.message);});
    return()=>controller.abort();
  },[base,course.version]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=new FormData(event.currentTarget);form.set("expectedCourseVersion",String(course.version));
    setBusy(true);setMessage("");
    try {
      const response=await fetch(base,{method:"POST",body:form});const data=await response.json() as {message?:string;cover:{assetId:string;altText:string;rightsOwner:string}|null;assetId:string;altText:string};
      if(!response.ok)throw new Error(data.message || "Cover upload failed.");
      setCover({assetId:data.assetId,altText:data.altText,rightsOwner:String(form.get("rightsOwner"))});
      setMessage("Cover saved privately. It will appear publicly only after the course is approved and published.");await onChanged();
    }catch(error){setMessage(error instanceof Error?error.message:"Cover upload failed.");}finally{setBusy(false);}
  }
  return <section className="csPanel">
    <h2>Course cover</h2><p>Upload the image shown on course cards and the course page. Landscape, 1920 × 1080 pixels. JPG, PNG or WebP, up to 10 MB.</p>
    {cover && <figure><img src={`${base}?image=1&v=${encodeURIComponent(cover.assetId)}`} alt={cover.altText} style={{width:"100%",maxWidth:640,aspectRatio:"16 / 9",objectFit:"contain"}}/><figcaption>Current cover · Rights owner: {cover.rightsOwner}</figcaption></figure>}
    {editable ? <form onSubmit={save}><fieldset disabled={busy} style={{border:0,padding:0,display:"grid",gap:16}}>
      <label>Cover image<input type="file" name="file" accept="image/jpeg,image/png,image/webp" required/></label>
      <label>Describe the image<input name="altText" maxLength={240} required placeholder="A short description for people using screen readers"/></label>
      <label>Image rights owner<input name="rightsOwner" maxLength={240} required/></label>
      <label><input type="checkbox" name="rightsConfirmed" required/> I have permission to use this image on TNGO TV.</label>
      <button type="submit">{busy?"Uploading cover…":cover?"Replace draft cover":"Upload cover"}</button>
    </fieldset></form> : <p>{course.status === "draft" ? "Your role can view this cover. An editor can upload it." : "The cover is locked with the course submission. Return to draft to replace it."}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
