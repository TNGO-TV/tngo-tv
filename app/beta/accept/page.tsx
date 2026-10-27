import {BetaShell} from '../beta-shell';
import { AcceptClient } from './accept-client';
import '../beta.css';
export const metadata={title:'Join TNGO'};
export default function Accept(){return <BetaShell><main className="betaPage"><h1>Join TNGO</h1><AcceptClient/></main></BetaShell>;}
