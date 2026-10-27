import { SiteHeader } from '../../site-header';
import { InviteClient } from './invite-client';
import '../beta.css';
export const metadata={title:'Invitation | TNGO',referrer:'no-referrer' as const};
export default function Invitation(){return <><SiteHeader foundations/><main className="betaPage"><h1>Join TNGO</h1><InviteClient/></main></>;}
