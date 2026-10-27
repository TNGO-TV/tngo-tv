import {env} from 'cloudflare:workers';
import {InvitationShell} from '../../invite/invite-shell';
import {clerkConfiguration,type ClerkEnvironment} from '../../../lib/server/clerk-configuration';
import {SettingsPanel} from './settings-panel';
import '../../invite/invite.css';
export const metadata={title:'Settings | TNGO'};
export default function AccountSettings(){const enabled=clerkConfiguration(env as ClerkEnvironment).enabled;return <InvitationShell><main className="invitationPage invitationSettingsPage"><h1>Settings</h1>{enabled?<SettingsPanel/>:<p role="status">Account access is unavailable.</p>}</main></InvitationShell>;}
