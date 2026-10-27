import {BetaShell} from '../beta-shell';
import { InviteClient } from './invite-client';
import '../beta.css';
export const metadata={title:'Invitation | TNGO',referrer:'no-referrer' as const};
export default function Invitation(){return <BetaShell><main className="betaPage"><h1>Join TNGO</h1><InviteClient/></main></BetaShell>;}
