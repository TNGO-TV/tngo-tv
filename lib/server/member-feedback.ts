import { invitationRateLimit } from './invitations';
import { BrandStudioInputError } from './brand-studio';
export function feedbackDetails(input:{message:unknown;url:unknown;width:unknown},origin:string){
 const message=typeof input.message==='string'?input.message.trim():'';let url:URL;try{url=new URL(String(input.url),origin);}catch{throw new BrandStudioInputError('FEEDBACK_INVALID','Check your feedback.');}
 const width=Number(input.width);if(!message||message.length>5000||url.origin!==origin||!Number.isInteger(width)||width<240||width>16384)throw new BrandStudioInputError('FEEDBACK_INVALID','Check your feedback.');
 // Query strings and fragments can contain invitation tokens and personal data.
 return {message,url:url.pathname.slice(0,2000),width};
}
export function feedbackImageType(bytes:Uint8Array,type:string){
 const png=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b);
 const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const webp=bytes.length>=16&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';
 if(bytes.length>5*1024*1024||!((png&&type==='image/png')||(jpeg&&type==='image/jpeg')||(webp&&type==='image/webp')))throw new BrandStudioInputError('SCREENSHOT_INVALID','Choose a PNG, JPEG or WebP under 5 MB.');return type;
}
export async function saveMemberFeedback(db:D1Database,bucket:R2Bucket,user:{accountUserId:string;role:string},details:ReturnType<typeof feedbackDetails>,screenshot?:{bytes:Uint8Array;type:string}){
 await invitationRateLimit(db,`feedback:${user.accountUserId}`,10);
 const id=`feedback_${crypto.randomUUID()}`,key=screenshot?`member-feedback/${id}`:null,at=new Date().toISOString();
 if(screenshot){feedbackImageType(screenshot.bytes,screenshot.type);await bucket.put(key!,screenshot.bytes,{httpMetadata:{contentType:screenshot.type},customMetadata:{owner:user.accountUserId}});}
 try{await db.prepare('INSERT INTO member_feedback(id,account_user_id,role,url,width,message,screenshot_key,screenshot_type,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,user.accountUserId,user.role,details.url,details.width,details.message,key,screenshot?.type??null,at,at).run();}catch(error){if(key)await bucket.delete(key);throw error;}return {id};
}
