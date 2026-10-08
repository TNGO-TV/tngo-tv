/** Provider return query values are never payment authority. Remove them before auth or page rendering. */
export function merchandiseReturnRedirect(request:Request):Response|null{
 const url=new URL(request.url);
 if(!/^\/shop\/orders\/merch_[a-f0-9]{64}$/.test(url.pathname)||!["payment_intent_client_secret","payment_intent","redirect_status"].some(key=>url.searchParams.has(key)))return null;
 const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
 if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405,headers:{...headers,allow:"GET, HEAD"}});
 return new Response(null,{status:303,headers:{...headers,location:url.pathname}});
}
