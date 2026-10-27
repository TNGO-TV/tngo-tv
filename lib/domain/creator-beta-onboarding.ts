import {normalizeCreatorHandle,RESERVED_CREATOR_HANDLES} from "./creator-signup";
export const CREATOR_BETA_STEPS=["profile","channel","payouts","review"] as const;
export type CreatorBetaStep=typeof CREATOR_BETA_STEPS[number];
export type CreatorApplication={displayName:string;handle:string;country:string;channelName:string;about:string;website:string;payoutCountry:string;accountHolder:string;bankAccount:string;taxInformation:string};
export type CreatorApplicationErrors=Partial<Record<keyof CreatorApplication,string>>;
export const EMPTY_CREATOR_APPLICATION:CreatorApplication={displayName:"",handle:"",country:"",channelName:"",about:"",website:"",payoutCountry:"",accountHolder:"",bankAccount:"",taxInformation:""};
export function creatorBetaStep(value:unknown):CreatorBetaStep {return CREATOR_BETA_STEPS.find(step=>step===value)??"profile";}
export function normalizeCreatorApplication(input:Record<string,unknown>):CreatorApplication {
  const result={...EMPTY_CREATOR_APPLICATION};
  for(const field of Object.keys(result) as Array<keyof CreatorApplication>)result[field]=typeof input[field]==="string"?(input[field] as string).trim():"";
  result.handle=normalizeCreatorHandle(result.handle);return result;
}
export function validateCreatorApplication(value:CreatorApplication,step:CreatorBetaStep|"all"="all"):CreatorApplicationErrors {
  const errors:CreatorApplicationErrors={};
  const length=(key:keyof CreatorApplication,min:number,max:number)=>{if(value[key].length<min||value[key].length>max||/[\x00-\x1f\x7f]/.test(value[key]))errors[key]="Check this field";};
  if(step==="profile"||step==="all") {
    length("displayName",1,100);length("handle",2,60);length("country",1,100);
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.handle)||RESERVED_CREATOR_HANDLES.includes(value.handle))errors.handle="Choose another username";
  }
  if(step==="channel"||step==="all") {
    length("channelName",2,100);length("about",1,600);length("website",0,300);
    if(value.website)try{const url=new URL(value.website);if(url.protocol!=="https:"||url.username||url.password)throw Error();}catch{errors.website="Use an HTTPS address";}
  }
  if(step==="payouts"||step==="all") {
    length("payoutCountry",0,100);length("accountHolder",0,160);length("bankAccount",0,200);length("taxInformation",0,500);
  }
  return errors;
}
