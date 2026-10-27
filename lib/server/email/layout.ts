import type { EmailMessage } from './transport';
export type TemplateInput={to:string;url:string;accountUserId?:string};
export function emailEscape(value:string){return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
/** Copy is OWNER TO CONFIRM. Public brand asset only; one action per message. */
export function emailLayout(input:TemplateInput,subject:string,label:string):EmailMessage{
 const url=new URL(input.url);if(url.protocol!=='https:'||!['tngo.tv','tngotv.com','tngo-tv-test.zenas-capetown.workers.dev'].includes(url.hostname)||url.username||url.password)throw Error('EMAIL_URL_INVALID');
 return {to:input.to,subject,text:`${subject}\n\n${label}\n${url.href}`,html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#0b0d0c;color:#f4f5ef;font-family:Arial,sans-serif"><main style="max-width:560px;margin:auto;padding:32px 20px"><img src="https://tngo.tv/branding/tngo-white-160.webp" alt="TNGO" width="160" height="63" style="display:block;width:160px;height:auto"><h1 style="font-size:24px">${emailEscape(subject)}</h1><p><a href="${emailEscape(url.href)}" style="display:inline-block;background:#c5da20;color:#0b0d0c;padding:14px 24px;border-radius:24px;text-decoration:none;font-weight:bold">${emailEscape(label)}</a></p></main></body></html>`};
}
