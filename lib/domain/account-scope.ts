/** Opaque account-switch guard. It grants no permission and contains no credential. */
export async function accountSubjectScope(accountUserId:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`tngo-account:${accountUserId}`));
 return Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
}
