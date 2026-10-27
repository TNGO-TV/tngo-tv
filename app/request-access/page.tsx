import { SiteHeader } from '../site-header';
import { AgeGateBoundary } from '../age-gate';
import { AccessForm } from './access-form';
import '../beta/beta.css';
export const metadata={title:'Request access | TNGO'};
export default function RequestAccess(){return <><AgeGateBoundary/><SiteHeader foundations/><main className="betaPage"><h1>Request access</h1><AccessForm/><a href="/sign-in">Sign in</a></main></>;}
