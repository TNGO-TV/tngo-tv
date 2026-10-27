import {BetaShell} from '../beta/beta-shell';
import { AgeGateBoundary } from '../age-gate';
import { AccessForm } from './access-form';
import '../beta/beta.css';
export const metadata={title:'Request access | TNGO'};
export default function RequestAccess(){return <BetaShell><AgeGateBoundary/><main className="betaPage"><h1>Request access</h1><AccessForm/><a href="/sign-in">Sign in</a></main></BetaShell>;}
