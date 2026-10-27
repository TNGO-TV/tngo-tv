import { invitationEmail,invitationRole,type InvitationRole } from './invitations';
export type InvitationImportRow={line:number;email:string;role:InvitationRole|null;brand:string;error:string|null};
/** RFC4180 quotes, CRLF, embedded commas/newlines; bounded at the HTTP boundary too. */
export function previewInvitationCsv(csv:string,existing:Set<string>,brands:Map<string,string>):InvitationImportRow[]{
 if(csv.length>512000)throw Error('CSV_TOO_LARGE');
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<csv.length;i++){const ch=csv[i];if(ch==='"'){if(quoted&&csv[i+1]==='"'){cell+='"';i++;}else if(quoted||!cell)quoted=!quoted;else throw Error('CSV_INVALID');}else if(ch===','&&!quoted){row.push(cell);cell='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&csv[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=ch;}
 if(quoted)throw Error('CSV_INVALID');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
 const header=rows.shift()?.map(x=>x.replace(/^\uFEFF/,'').trim().toLowerCase());if(header?.join(',')!=='email,role,brand')throw Error('CSV_HEADER_REQUIRED');if(rows.length>1000)throw Error('CSV_ROW_LIMIT');
 const seen=new Set(existing);return rows.map((values,index)=>{const email=invitationEmail(values[0]),role=invitationRole(values[1]?.trim().toLowerCase()),brand=brands.get(values[2]?.trim().toLowerCase())??'';const error=values.length!==3?'Invalid columns':!email?'Invalid email':!role?'Invalid role':role==='brand'&&!brand?'Choose a brand':seen.has(email)?'Duplicate email':null;if(email)seen.add(email);return {line:index+2,email:email??values[0]??'',role,brand:role==='brand'?brand:'',error};});
}
