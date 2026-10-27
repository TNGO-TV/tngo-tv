import {env} from 'cloudflare:workers';
import {SiteHeader} from '../../site-header';
import {clerkConfiguration,type ClerkEnvironment} from '../../../lib/server/clerk-configuration';
import {SettingsPanel} from './settings-panel';
import '../../beta/beta.css';
export const metadata={title:'Settings | TNGO'};
export default function AccountSettings(){const enabled=clerkConfiguration(env as ClerkEnvironment).enabled;return <><SiteHeader foundations/><main className="betaPage"><h1>Settings</h1>{enabled?<SettingsPanel/>:<p role="status">Account access is unavailable.</p>}</main></>;}
